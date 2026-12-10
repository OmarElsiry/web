BEGIN;

CREATE FUNCTION public.cancel_sale_invoice(p_actor text, p_id text, p_version text, p_payment_acknowledged boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  invoice public."Invoice"%ROWTYPE;
  customer_balance numeric;
  debt numeric;
  draft_id text := 'order-draft:sale:' || p_id;
  draft_action text;
  movement_id text;
  movement_location text;
  invoiced_stock jsonb;
  moved_stock jsonb;
  version text;
  result jsonb;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public."User" AS actor WHERE actor.id = p_actor AND actor.role <> 'READ_ONLY'
      AND (actor.role = 'ROOT' OR COALESCE('invoices' = ANY(actor.permissions), false)
        OR (COALESCE(cardinality(actor.permissions), 0) = 0 AND actor.role IN ('ADMIN', 'ACCOUNTANT', 'SALESPERSON')))
  ) THEN RETURN jsonb_build_object('error', 'forbidden'); END IF;
  IF p_id IS NULL OR length(p_id) NOT BETWEEN 1 AND 150 THEN
    RETURN jsonb_build_object('error', 'order_missing');
  END IF;

  -- Serialize with opening, saving, or discarding an order edit.
  PERFORM pg_advisory_xact_lock(hashtextextended(draft_id, 0));
  SELECT action INTO draft_action FROM public."AuditLog" WHERE id = draft_id;
  IF draft_action = 'ORDER_EDIT_DISCARDED' AND p_version IS NOT NULL THEN
    RETURN jsonb_build_object('id', p_id);
  ELSIF draft_action = 'ORDER_EDIT_DRAFT' THEN
    RETURN jsonb_build_object('error', 'invoice_edit_in_progress');
  ELSIF draft_action IS NOT NULL THEN
    RETURN jsonb_build_object('error', 'order_missing');
  END IF;

  SELECT * INTO invoice FROM public."Invoice" WHERE id = p_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'order_missing'); END IF;
  IF invoice."customerId" IS NOT NULL THEN
    SELECT balance INTO customer_balance FROM public."Customer" WHERE id = invoice."customerId" FOR UPDATE;
    IF NOT FOUND THEN RETURN jsonb_build_object('error', 'contact_missing'); END IF;
  END IF;
  SELECT * INTO invoice FROM public."Invoice" WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'order_missing'); END IF;

  version := md5(to_jsonb(invoice)::text);
  IF p_version IS NOT NULL AND p_version IS DISTINCT FROM version THEN
    RETURN jsonb_build_object('error', 'invoice_changed');
  END IF;
  IF EXISTS (SELECT 1 FROM public."Refund" WHERE "invoiceId" = p_id) THEN
    RETURN jsonb_build_object('error', 'has_refunds');
  END IF;

  debt := invoice."totalAmount" - invoice."amountPaid";
  -- A checkout can include payment of earlier debt. Only reverse amounts that belong to this sale.
  IF debt < 0 OR invoice."amountPaid" < 0 OR (debt > 0 AND invoice."customerId" IS NULL) THEN
    RETURN jsonb_build_object('error', 'cancel_payment_history');
  END IF;

  -- Customer payments are not allocated to individual invoices. Do not assume which debt they settled.
  IF debt > 0 AND (customer_balance < debt
    OR invoice."currentBalance" - invoice."previousBalance" <> debt
    OR EXISTS (
      SELECT 1 FROM public."AuditLog" AS payment
      WHERE payment.action = 'CUSTOMER_PAYMENT' AND payment.status AND payment.timestamp >= invoice.date
        AND public.read_order_audit_metadata(payment.reason)->>'customerId' = invoice."customerId"
    )
    OR EXISTS (
      SELECT 1 FROM public."Invoice" AS later
      WHERE later."customerId" = invoice."customerId" AND later.id <> p_id AND later.date >= invoice.date
        AND (later.date = invoice.date OR later."previousBalance" < debt OR later."currentBalance" < debt)
    )
  ) THEN RETURN jsonb_build_object('error', 'cancel_payment_history'); END IF;

  -- Require an explicit, unique link and matching product quantities before reversing stock.
  SELECT CASE WHEN count(*) = 1 THEN min(id) END INTO movement_id
  FROM public."Transaction" WHERE type = 'SALE' AND notes = 'Invoice #' || p_id;
  SELECT "fromLocationId" INTO movement_location FROM public."Transaction"
  WHERE id = movement_id AND type = 'SALE' AND notes = 'Invoice #' || p_id FOR UPDATE;
  IF movement_location IS NULL THEN RETURN jsonb_build_object('error', 'sale_movement_missing'); END IF;

  SELECT jsonb_object_agg(product_id, quantity) INTO invoiced_stock FROM (
    SELECT "productId" AS product_id, sum(quantity) AS quantity
    FROM public."InvoiceItem" WHERE "invoiceId" = p_id GROUP BY "productId"
  ) AS lines;
  SELECT jsonb_object_agg(product_id, quantity) INTO moved_stock FROM (
    SELECT "productId" AS product_id, sum(quantity) AS quantity
    FROM public."TransactionItem" WHERE "transactionId" = movement_id GROUP BY "productId"
  ) AS lines;
  IF invoiced_stock IS NULL OR invoiced_stock IS DISTINCT FROM moved_stock
    OR EXISTS (SELECT 1 FROM public."InvoiceItem" WHERE "invoiceId" = p_id AND quantity <= 0)
    OR EXISTS (SELECT 1 FROM public."TransactionItem" WHERE "transactionId" = movement_id AND quantity <= 0)
  THEN RETURN jsonb_build_object('error', 'sale_movement_missing'); END IF;

  IF p_version IS NULL THEN
    RETURN jsonb_build_object('version', version, 'totalAmount', invoice."totalAmount", 'amountPaid', invoice."amountPaid");
  END IF;
  IF invoice."amountPaid" > 0 AND p_payment_acknowledged IS DISTINCT FROM true THEN
    RETURN jsonb_build_object('error', 'cancel_payment_acknowledgement');
  END IF;

  -- Reuse the established stock/debt reversal and audit snapshot within one transaction.
  result := public.manage_order_draft(p_actor, 'sale', p_id, 'begin', NULL);
  IF result ? 'error' THEN RETURN result; END IF;
  result := public.manage_order_draft(p_actor, 'sale', p_id, 'discard', NULL);
  IF result->>'id' IS DISTINCT FROM p_id THEN
    RAISE EXCEPTION USING MESSAGE = 'save_failed', ERRCODE = 'P0001';
  END IF;
  UPDATE public."AuditLog"
  SET reason = (reason::jsonb || jsonb_build_object('cancelledFromInvoice', true,
    'paymentAcknowledged', invoice."amountPaid" > 0))::text
  WHERE id = draft_id;
  RETURN result;
EXCEPTION WHEN raise_exception THEN
  RETURN jsonb_build_object('error', SQLERRM);
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_sale_invoice(text, text, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_sale_invoice(text, text, text, boolean) TO service_role;
NOTIFY pgrst, 'reload schema';

COMMIT;
