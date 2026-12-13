BEGIN;

SET LOCAL lock_timeout = '5s';

ALTER TABLE public."RefundItem"
  ADD COLUMN "invoiceItemId" text REFERENCES public."InvoiceItem"(id) ON UPDATE CASCADE ON DELETE SET NULL;
CREATE INDEX "RefundItem_invoiceItemId_idx" ON public."RefundItem" ("invoiceItemId");

-- NULL means a legacy return with no known account allocation.
ALTER TABLE public."Refund" ADD COLUMN "debtApplied" numeric
  CHECK ("debtApplied" BETWEEN 0 AND "totalAmount");

-- Old refunds identify the SKU only. Allocate those quantities consistently across
-- the original lines while preserving exact line links for new refunds.
CREATE FUNCTION public.invoice_refund_availability(p_invoice_id text)
RETURNS TABLE ("itemId" text, "productId" text, quantity integer, subtotal numeric, available integer)
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  WITH returned AS (
    SELECT item."invoiceItemId", item."productId", sum(item.quantity) AS quantity
    FROM public."RefundItem" AS item
    JOIN public."Refund" AS refund ON refund.id = item."refundId"
    WHERE refund."invoiceId" = p_invoice_id
    GROUP BY item."invoiceItemId", item."productId"
  ),
  slots AS (
    -- Production stores quantities as numeric. Checkout and returns use whole units.
    SELECT line.id, line."productId", line.quantity::integer AS quantity, line.subtotal,
      greatest(line.quantity - COALESCE(matched.quantity, 0), 0) AS remaining
    FROM public."InvoiceItem" AS line
    LEFT JOIN returned AS matched ON matched."invoiceItemId" = line.id
    WHERE line."invoiceId" = p_invoice_id
      AND line.quantity BETWEEN 1 AND 2147483647 AND line.quantity = trunc(line.quantity)
  ),
  ordered AS (
    SELECT *, COALESCE(sum(remaining) OVER (
      PARTITION BY "productId" ORDER BY id COLLATE "C" ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
    ), 0) AS earlier
    FROM slots
  )
  SELECT line.id, line."productId", line.quantity, line.subtotal,
    greatest(line.remaining - greatest(COALESCE(legacy.quantity, 0) - line.earlier, 0), 0)::integer
  FROM ordered AS line
  LEFT JOIN returned AS legacy ON legacy."invoiceItemId" IS NULL AND legacy."productId" = line."productId";
$$;

CREATE FUNCTION public.record_order_refund(p_actor text, p_refund_id text, p_invoice_id text, p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  invoice public."Invoice"%ROWTYPE;
  customer_id text;
  live_balance numeric;
  later_debt numeric;
  applied numeric := 0;
  linked record;
  item jsonb;
  items jsonb := p_payload->'items';
  product_id text;
  linked_id text;
  warehouse_id text;
  movement_id text;
  units integer;
  quoted_price numeric;
  refund_amount numeric;
  total numeric := 0;
  already_refunded numeric := 0;
  condition text;
  reason text := NULLIF(left(btrim(p_payload->>'reason'), 1000), '');
  request_key text := 'order-refund:' || p_refund_id;
  fingerprint text := md5(jsonb_build_array(p_invoice_id, p_payload)::text);
  existing public."AuditLog"%ROWTYPE;
  recorded_at timestamp := timezone('UTC', clock_timestamp());
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public."User" AS actor WHERE id = p_actor AND actor.role <> 'READ_ONLY' AND (
      actor.role = 'ROOT' OR COALESCE('invoices' = ANY(actor.permissions), false)
      OR (COALESCE(cardinality(actor.permissions), 0) = 0 AND actor.role IN ('ADMIN', 'ACCOUNTANT', 'SALESPERSON'))
    )
  ) THEN RETURN jsonb_build_object('error', 'forbidden'); END IF;

  IF p_refund_id IS NULL OR p_refund_id = '' OR jsonb_typeof(items) IS DISTINCT FROM 'array' THEN
    RETURN jsonb_build_object('error', 'invalid_refund');
  END IF;
  IF jsonb_array_length(items) NOT BETWEEN 1 AND 500 THEN
    RETURN jsonb_build_object('error', 'invalid_refund');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(request_key, 0));
  SELECT * INTO existing FROM public."AuditLog" WHERE id = request_key;
  IF FOUND THEN
    IF existing."userId" = p_actor AND existing.reason = fingerprint THEN
      RETURN (SELECT jsonb_build_object('id', id, 'debtApplied', "debtApplied", 'reimburse', "totalAmount" - "debtApplied")
            FROM public."Refund" WHERE id = p_refund_id);
    END IF;
    RETURN jsonb_build_object('error', 'invalid_refund');
  END IF;

  IF p_invoice_id IS NOT NULL THEN
    SELECT "customerId" INTO customer_id FROM public."Invoice" WHERE id = p_invoice_id;
    IF customer_id IS NOT NULL THEN
      SELECT balance INTO live_balance FROM public."Customer" WHERE id = customer_id FOR UPDATE;
      IF NOT FOUND THEN RETURN jsonb_build_object('error', 'refund_invoice_changed'); END IF;
    END IF;
    -- Serialize with correction and withdrawal before consulting prices and previous returns.
    SELECT * INTO invoice FROM public."Invoice" WHERE id = p_invoice_id FOR UPDATE;
    IF NOT FOUND OR invoice."customerId" IS DISTINCT FROM customer_id THEN
      RETURN jsonb_build_object('error', 'refund_invoice_changed');
    END IF;
    SELECT COALESCE(sum("totalAmount"), 0) INTO already_refunded
    FROM public."Refund" WHERE "invoiceId" = p_invoice_id;
  END IF;

  SELECT id INTO warehouse_id FROM public."Location" WHERE type = 'WAREHOUSE' ORDER BY name, id LIMIT 1;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'refund_warehouse_missing'); END IF;

  recorded_at := date_trunc('milliseconds', timezone('UTC', clock_timestamp()));
  INSERT INTO public."Refund" (id, "invoiceId", "userId", "totalAmount", reason, "createdAt")
  VALUES (p_refund_id, p_invoice_id, p_actor, 0, reason, recorded_at);

  FOR item IN SELECT row FROM jsonb_array_elements(items) AS lines(row)
    ORDER BY row->>'productId', row->>'itemId', row->>'condition'
  LOOP
    product_id := item->>'productId';
    linked_id := NULLIF(item->>'itemId', '');
    condition := item->>'condition';
    quoted_price := (item->>'unitPrice')::numeric;
    IF product_id IS NULL OR condition IS NULL OR condition NOT IN ('NEW', 'DEFECTIVE')
      OR COALESCE((item->>'quantity')::numeric, 0) NOT BETWEEN 1 AND 2147483647
      OR (item->>'quantity')::numeric <> trunc((item->>'quantity')::numeric)
      OR COALESCE(quoted_price, -1) NOT BETWEEN 0 AND 1000000000000
    THEN RAISE EXCEPTION USING MESSAGE = 'invalid_refund', ERRCODE = 'P0001'; END IF;

    units := (item->>'quantity')::integer;
    IF p_invoice_id IS NOT NULL THEN
      SELECT * INTO linked FROM public.invoice_refund_availability(p_invoice_id) AS line
      WHERE line."itemId" = linked_id AND line."productId" = product_id;
      IF NOT FOUND OR linked.available < units
        OR (item ? 'expectedAvailable' AND (item->>'expectedAvailable')::integer IS DISTINCT FROM linked.available)
        OR abs(quoted_price - linked.subtotal / linked.quantity) > greatest(0.00000001, abs(quoted_price) * 0.000000000001)
      THEN RAISE EXCEPTION USING MESSAGE = 'refund_invoice_changed', ERRCODE = 'P0001'; END IF;

      -- Cumulative rounding pays a line's exact sold subtotal even across partial returns.
      refund_amount := round(linked.subtotal * (linked.quantity - linked.available + units) / linked.quantity, 2)
                     - round(linked.subtotal * (linked.quantity - linked.available) / linked.quantity, 2);
    ELSE
      linked_id := NULL;
      refund_amount := round(quoted_price * units, 2);
    END IF;

    total := total + refund_amount;
    IF total > 1000000000000 OR (p_invoice_id IS NOT NULL AND total + already_refunded > invoice."totalAmount")
    THEN RAISE EXCEPTION USING MESSAGE = 'refund_exceeds_total', ERRCODE = 'P0001'; END IF;

    UPDATE public."Product"
    SET "totalRefunded" = "totalRefunded" + units,
      "defectiveStock" = "defectiveStock" + CASE WHEN condition = 'DEFECTIVE' THEN units ELSE 0 END
    WHERE id = product_id;
    IF NOT FOUND THEN RAISE EXCEPTION USING MESSAGE = 'invalid_refund', ERRCODE = 'P0001'; END IF;

    INSERT INTO public."RefundItem" (id, "refundId", "invoiceItemId", "productId", quantity, "unitPrice", condition)
    VALUES (gen_random_uuid()::text, p_refund_id, linked_id, product_id, units,
      refund_amount / units, condition::public."RefundCondition");

    IF condition = 'NEW' THEN
      PERFORM public.apply_order_stock(warehouse_id, jsonb_build_array(jsonb_build_object('productId', product_id, 'quantity', units)), 1);
    END IF;

    movement_id := gen_random_uuid()::text;
    INSERT INTO public."Transaction" (id, type, date, "toLocationId", "createdById", notes)
    VALUES (movement_id,
      (CASE WHEN condition = 'NEW' THEN 'REFUND_RESTOCK' ELSE 'REFUND_DEFECTIVE' END)::public."TransactionType",
      recorded_at, warehouse_id, p_actor,
      format('Refund for Invoice #%s%s', COALESCE(p_invoice_id, 'N/A'), CASE WHEN reason IS NULL THEN '' ELSE ' - ' || reason END));
    INSERT INTO public."TransactionItem" (id, "transactionId", "productId", quantity)
    VALUES (gen_random_uuid()::text, movement_id, product_id, units);
  END LOOP;

  -- A return settles the unpaid part first. Never pay down another sale
  -- with a cash return. Account payments settle older debt first.
  IF customer_id IS NOT NULL THEN
    SELECT COALESCE(sum(greatest(0, later."totalAmount" - later."amountPaid" -
      COALESCE((SELECT sum(r."debtApplied") FROM public."Refund" r WHERE r."invoiceId" = later.id), 0))), 0)
    INTO later_debt FROM public."Invoice" later
    WHERE later."customerId" = customer_id AND later.date > invoice.date;
    applied := greatest(0, least(total, invoice."totalAmount" - invoice."amountPaid" - already_refunded,
                                  live_balance - later_debt));
    IF applied > 0 THEN
      UPDATE public."Customer" SET balance = balance - applied, "updatedAt" = recorded_at WHERE id = customer_id;
    END IF;
  END IF;
  UPDATE public."Refund" SET "totalAmount" = total, "debtApplied" = applied WHERE id = p_refund_id;
  INSERT INTO public."AuditLog" (id, "userId", action, details, reason, timestamp)
  VALUES (request_key, p_actor, 'ORDER_REFUND', format('Refund #%s. Total: %s. Debt reduction: %s. To reimburse: %s', p_refund_id, total, applied, total - applied), fingerprint, recorded_at);
  RETURN (SELECT jsonb_build_object('id', id, 'debtApplied', "debtApplied", 'reimburse', "totalAmount" - "debtApplied")
            FROM public."Refund" WHERE id = p_refund_id);
EXCEPTION
  WHEN raise_exception THEN RETURN jsonb_build_object('error', SQLERRM);
  WHEN foreign_key_violation OR unique_violation OR numeric_value_out_of_range OR invalid_text_representation THEN
    RETURN jsonb_build_object('error', 'invalid_refund');
END;
$$;

REVOKE ALL ON FUNCTION public.invoice_refund_availability(text), public.record_order_refund(text, text, text, jsonb)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_order_refund(text, text, text, jsonb) TO service_role;

-- Apply an explicit opening correction under the checkout lock. It is an
-- independent account entry, not merchandise revenue or a customer payment.
DO $migration$
DECLARE
  definition text := pg_get_functiondef('public.post_sale_order(text,jsonb,jsonb)'::regprocedure);
  anchor constant text := '  previous_balance := COALESCE(customer.balance, 0);';
  history_anchor constant text := '    -- Work backwards from the locked live balance, preserving payments made after this sale.';
  correction constant text := $code$
  IF p_payload ? 'balanceCorrection' THEN
    IF p_original IS NOT NULL OR customer_id IS NULL
      OR jsonb_typeof(p_payload#>'{balanceCorrection,expected}') IS DISTINCT FROM 'number'
      OR jsonb_typeof(p_payload#>'{balanceCorrection,value}') IS DISTINCT FROM 'number'
      OR abs((p_payload#>>'{balanceCorrection,value}')::numeric) > 1000000000000
      OR round((p_payload#>>'{balanceCorrection,value}')::numeric, 2) <> (p_payload#>>'{balanceCorrection,value}')::numeric
    THEN RAISE EXCEPTION 'invalid_order'; END IF;
    IF previous_balance IS DISTINCT FROM (p_payload#>>'{balanceCorrection,expected}')::numeric
    THEN RAISE EXCEPTION 'balance_changed'; END IF;
    previous_balance := (p_payload#>>'{balanceCorrection,value}')::numeric;
    IF previous_balance <> customer.balance THEN
      UPDATE public."Customer" SET balance = previous_balance, "updatedAt" = sold_at WHERE id = customer_id;
      INSERT INTO public."AuditLog" (id, "userId", action, details, reason, timestamp)
      VALUES (gen_random_uuid()::text, p_actor, 'CUSTOMER_BALANCE_ADJUSTMENT',
        format('Opening balance for %s: %s → %s', customer.name, customer.balance, previous_balance),
        jsonb_build_object('customerId', customer_id, 'previousBalance', customer.balance,
          'newBalance', previous_balance, 'delta', previous_balance - customer.balance)::text, sold_at);
    END IF;
  END IF;
$code$;
  history constant text := $code$
    -- Reissuing an earlier draft must not pull later credits or corrections into its opening balance.
    SELECT previous_balance + COALESCE(sum(r."debtApplied"), 0) INTO previous_balance
    FROM public."Refund" r JOIN public."Invoice" i ON i.id = r."invoiceId"
    WHERE i."customerId" = customer_id AND r."createdAt" > sold_at;
    SELECT previous_balance - COALESCE(sum((public.read_order_audit_metadata(reason)->>'delta')::numeric), 0) INTO previous_balance
    FROM public."AuditLog" WHERE action = 'CUSTOMER_BALANCE_ADJUSTMENT' AND status
      AND timestamp > sold_at AND public.read_order_audit_metadata(reason)->>'customerId' = customer_id;
$code$;
BEGIN
  IF strpos(definition, anchor) = 0 OR strpos(definition, history_anchor) = 0 THEN
    RAISE EXCEPTION 'Unexpected post_sale_order definition';
  END IF;
  EXECUTE replace(replace(definition, anchor, anchor || correction), history_anchor, history_anchor || history);
END;
$migration$;

NOTIFY pgrst, 'reload schema';
COMMIT;
