BEGIN;
SET LOCAL lock_timeout = '5s';

-- The list is limited to 50 invoices, but the FIFO cap must include *all*
-- newer invoices, even those outside the current page or date filter.
CREATE FUNCTION public.invoice_settlement_snapshot(p_id text)
RETURNS TABLE (total numeric, refunded numeric, applied numeric, balance numeric, due numeric)
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT sale."totalAmount", returned.refunded, returned.applied, customer.balance,
    CASE WHEN sale."customerId" IS NULL THEN greatest(0, sale."totalAmount" - sale."amountPaid" - returned.refunded)
      ELSE greatest(0, least(sale."totalAmount" - sale."amountPaid" - returned.refunded, customer.balance - newer.debt))
    END
  FROM public."Invoice" sale
  LEFT JOIN public."Customer" customer ON customer.id = sale."customerId"
  CROSS JOIN LATERAL (
    SELECT COALESCE(sum(r."totalAmount"),0) AS refunded,
      CASE WHEN count(*) = count(r."debtApplied") THEN COALESCE(sum(r."debtApplied"),0) END AS applied
    FROM public."Refund" r WHERE r."invoiceId" = sale.id
  ) returned
  CROSS JOIN LATERAL (
    SELECT COALESCE(sum(greatest(0, later."totalAmount" - later."amountPaid" -
      COALESCE((SELECT sum(r."debtApplied") FROM public."Refund" r WHERE r."invoiceId" = later.id), 0))), 0) AS debt
    FROM public."Invoice" later
    WHERE later."customerId" = sale."customerId" AND later.date > sale.date
  ) newer
  WHERE sale.id = p_id;
$$;

CREATE FUNCTION public.invoice_settlements(p_actor text, p_ids jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public."User" AS actor WHERE id = p_actor AND (
      actor.role = 'ROOT' OR COALESCE('invoices' = ANY(actor.permissions), false)
      OR (COALESCE(cardinality(actor.permissions), 0) = 0 AND actor.role IN ('ADMIN', 'ACCOUNTANT', 'SALESPERSON', 'READ_ONLY'))
    )
  ) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501'; END IF;
  IF jsonb_typeof(p_ids) IS DISTINCT FROM 'array' OR jsonb_array_length(p_ids) > 50 THEN
    RAISE EXCEPTION 'invalid_invoice_selection';
  END IF;
  RETURN (
    SELECT COALESCE(jsonb_object_agg(requested.id, jsonb_build_object(
      'liveBalance', summary.balance, 'invoiceDue', CASE WHEN summary.applied IS NOT NULL THEN summary.due END,
      'refundedAmount', summary.refunded, 'debtApplied', summary.applied,
      'asOf', statement_timestamp()
    )), '{}'::jsonb)
    FROM jsonb_array_elements_text(p_ids) requested(id)
    CROSS JOIN LATERAL public.invoice_settlement_snapshot(requested.id) summary
  );
END;
$$;
REVOKE ALL ON FUNCTION public.invoice_settlement_snapshot(text), public.invoice_settlements(text,jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.invoice_settlements(text,jsonb) TO service_role;

-- Single read snapshot. Use the sold line and the same cumulative rounding,
-- customer debt cap and protection of newer sales as record_order_refund.
CREATE FUNCTION public.preview_order_refund(p_actor text, p_invoice_id text, p_items jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  summary record;
  total numeric;
  applied numeric := 0;
  matched integer;
  unique_lines integer;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public."User" AS actor WHERE id = p_actor AND actor.role <> 'READ_ONLY' AND (
      actor.role = 'ROOT' OR COALESCE('invoices' = ANY(actor.permissions), false)
      OR (COALESCE(cardinality(actor.permissions), 0) = 0 AND actor.role IN ('ADMIN', 'ACCOUNTANT', 'SALESPERSON'))
    )
  ) THEN RETURN jsonb_build_object('error', 'forbidden'); END IF;
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' THEN
    RETURN jsonb_build_object('error', 'invalid_refund');
  END IF;
  IF jsonb_array_length(p_items) NOT BETWEEN 1 AND 500 THEN
    RETURN jsonb_build_object('error', 'invalid_refund');
  END IF;

  SELECT * INTO summary FROM public.invoice_settlement_snapshot(p_invoice_id);
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'refund_invoice_changed'); END IF;

  SELECT count(*), count(DISTINCT line."itemId"),
    sum(round(line.subtotal * (line.quantity - line.available + requested.quantity) / line.quantity, 2)
      - round(line.subtotal * (line.quantity - line.available) / line.quantity, 2))
  INTO matched, unique_lines, total
  FROM public.invoice_refund_availability(p_invoice_id) line
  JOIN jsonb_to_recordset(p_items) AS requested(
    "itemId" text, "productId" text, quantity integer, "expectedAvailable" integer, "unitPrice" numeric
  ) USING ("itemId", "productId")
  WHERE requested.quantity BETWEEN 1 AND line.available
    AND requested."expectedAvailable" = line.available
    AND abs(requested."unitPrice" - line.subtotal / line.quantity)
      <= greatest(0.00000001, abs(requested."unitPrice") * 0.000000000001);

  IF matched <> jsonb_array_length(p_items) OR unique_lines <> matched THEN
    RETURN jsonb_build_object('error', 'refund_invoice_changed');
  END IF;
  IF total > 1000000000000 OR total + summary.refunded > summary.total THEN
    RETURN jsonb_build_object('error', 'refund_exceeds_total');
  END IF;
  IF summary.balance IS NOT NULL THEN applied := least(total, summary.due); END IF;
  RETURN jsonb_build_object('total', total, 'debtApplied', applied, 'reimburse', total - applied,
    'balanceBefore', summary.balance, 'balanceAfter', summary.balance - applied);
EXCEPTION WHEN numeric_value_out_of_range OR invalid_text_representation OR invalid_parameter_value THEN
  RETURN jsonb_build_object('error', 'invalid_refund');
END;
$$;
REVOKE ALL ON FUNCTION public.preview_order_refund(text,text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.preview_order_refund(text,text,jsonb) TO service_role;

-- Compare against the actual locked allocation. Raising (not returning) here
-- rolls back all stock and account changes in the existing exception block.
-- Older clients omit the quote. Existing request IDs retain replay semantics.
DO $migration$
DECLARE
  definition text := pg_get_functiondef('public.record_order_refund(text,text,text,jsonb)'::regprocedure);
  anchor constant text := '  UPDATE public."Refund" SET "totalAmount" = total, "debtApplied" = applied';
  guard constant text := $code$
  IF p_payload ? 'expectedQuote' AND p_payload->'expectedQuote' IS DISTINCT FROM
      jsonb_build_object('total', total, 'debtApplied', applied, 'reimburse', total - applied,
        'balanceBefore', live_balance, 'balanceAfter', live_balance - applied)
  THEN RAISE EXCEPTION 'refund_quote_changed'; END IF;
$code$;
BEGIN
  IF strpos(definition, anchor) = 0 THEN
    RAISE EXCEPTION 'Unexpected record_order_refund definition';
  END IF;
  EXECUTE replace(definition, anchor, guard || anchor);
END;
$migration$;

NOTIFY pgrst, 'reload schema';
COMMIT;
