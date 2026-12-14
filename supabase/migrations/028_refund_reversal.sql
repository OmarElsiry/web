BEGIN;
SET LOCAL lock_timeout = '5s';

-- Capture exact warehouse and movement IDs while record_order_refund still
-- owns the original locks. Never infer them from dates, notes or today's
-- default warehouse. Pre-migration receipts remain visible but cannot be voided.
CREATE TABLE zone_internal.refund_receipts (
  id text PRIMARY KEY, posted bigint NOT NULL, warehouse text NOT NULL,
  buyer text, receipt jsonb NOT NULL, lines jsonb NOT NULL, movements text[] NOT NULL,
  reversed_by text, reversal jsonb, result jsonb
);
REVOKE ALL ON zone_internal.refund_receipts FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION zone_internal.clear_refund_receipts() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  TRUNCATE zone_internal.refund_receipts;
  RETURN NULL;
END $$;
CREATE TRIGGER zone_reset_refund_receipts AFTER TRUNCATE ON public."AuditLog"
FOR EACH STATEMENT EXECUTE FUNCTION zone_internal.clear_refund_receipts();

DO $upgrade$
DECLARE
  def text := pg_get_functiondef('public.record_order_refund(text,text,text,jsonb)'::regprocedure);
  declaration text := '  movement_id text;';
  append_id text := '    movement_id := gen_random_uuid()::text;';
  lock_line text := '  PERFORM pg_advisory_xact_lock(hashtextextended(request_key, 0));';
  snapshot text := $body$
  INSERT INTO zone_internal.refund_receipts(id,posted,warehouse,buyer,receipt,lines,movements)
  SELECT r.id, marker.seq, warehouse_id, customer_id, to_jsonb(r),
    (SELECT jsonb_agg(to_jsonb(i) ORDER BY i.id) FROM public."RefundItem" i WHERE i."refundId"=r.id),
    movement_ids
  FROM public."Refund" r CROSS JOIN LATERAL (
    SELECT seq FROM zone_internal.changes WHERE entity='AuditLog' AND ref=request_key AND kind='INSERT'
    ORDER BY seq DESC LIMIT 1
  ) marker WHERE r.id=p_refund_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'invalid_refund'; END IF;
$body$;
BEGIN
  -- The original function has a retry return before the insert. Only capture
  -- on the new-write path, immediately after its ORDER_REFUND audit entry.
  IF strpos(def,declaration)=0 OR strpos(def,append_id)=0 OR strpos(def,lock_line)=0
    OR strpos(def,'fingerprint, recorded_at);')=0 THEN RAISE EXCEPTION 'Unexpected refund writer'; END IF;
  def := replace(def,declaration,declaration || ' movement_ids text[] := ARRAY[]::text[];');
  def := replace(def,append_id,append_id || ' movement_ids := array_append(movement_ids,movement_id);');
  def := replace(def,lock_line,lock_line || $guard$
  IF EXISTS (SELECT FROM zone_internal.refund_receipts WHERE id=p_refund_id AND reversed_by IS NOT NULL)
    THEN RETURN '{"error":"refund_reversed"}'::jsonb; END IF;
$guard$);
  EXECUTE replace(def,'fingerprint, recorded_at);','fingerprint, recorded_at);' || snapshot);
END $upgrade$;

CREATE FUNCTION public.reverse_order_refund(p_actor text,p_refund_id text,p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  source zone_internal.refund_receipts%ROWTYPE;
  original public."Refund"%ROWTYPE;
  invoice_id text;
  units record;
  movement_id text := 'refund-reversal:' || p_refund_id;
  movement_written boolean := false;
  reviewed_at timestamp := timezone('UTC',clock_timestamp());
  explanation text := btrim(p_payload->>'reason');
  result_data jsonb;
BEGIN
  IF NOT EXISTS (SELECT FROM public."User" u WHERE u.id=p_actor AND
      (u.role='ROOT' OR (u.role='ADMIN' AND (coalesce(cardinality(u.permissions),0)=0 OR 'invoices'=ANY(u.permissions)))))
    THEN RETURN '{"error":"forbidden"}'; END IF;
  IF jsonb_typeof(p_payload->'reason') IS DISTINCT FROM 'string' OR length(explanation) NOT BETWEEN 1 AND 300
      OR explanation !~ '[^[:space:]]' OR p_payload->'payoutReviewed' IS DISTINCT FROM 'true'::jsonb
      OR jsonb_typeof(p_payload->'total') IS DISTINCT FROM 'number'
      OR jsonb_typeof(p_payload->'debtApplied') IS DISTINCT FROM 'number'
    THEN RETURN '{"error":"review_required"}'; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('order-refund:' || p_refund_id,0));
  SELECT * INTO source FROM zone_internal.refund_receipts WHERE id=p_refund_id FOR UPDATE;
  IF NOT FOUND THEN RETURN '{"error":"legacy_refund"}'; END IF;
  IF source.reversed_by IS NOT NULL THEN
    IF source.reversed_by=p_actor AND source.reversal=p_payload THEN RETURN source.result; END IF;
    RETURN '{"error":"refund_reversed"}';
  END IF;

  -- Match checkout, refund and sale correction lock order.
  invoice_id := source.receipt->>'invoiceId';
  IF source.buyer IS NOT NULL THEN
    PERFORM 1 FROM public."Customer" WHERE id=source.buyer FOR UPDATE;
    IF NOT FOUND THEN RETURN '{"error":"history_changed"}'; END IF;
  END IF;
  IF invoice_id IS NOT NULL THEN
    PERFORM 1 FROM public."Invoice" WHERE id=invoice_id AND "customerId" IS NOT DISTINCT FROM source.buyer FOR UPDATE;
    IF NOT FOUND THEN RETURN '{"error":"history_changed"}'; END IF;
  END IF;
  SELECT * INTO original FROM public."Refund" WHERE id=p_refund_id FOR UPDATE;
  IF NOT FOUND OR to_jsonb(original) IS DISTINCT FROM source.receipt
    OR original."debtApplied" IS NULL OR (original."debtApplied">0 AND source.buyer IS NULL)
    OR (p_payload->'total') IS DISTINCT FROM source.receipt->'totalAmount'
    OR (p_payload->'debtApplied') IS DISTINCT FROM source.receipt->'debtApplied'
    THEN RETURN '{"error":"history_changed"}'; END IF;

  PERFORM 1 FROM public."RefundItem" WHERE "refundId"=p_refund_id ORDER BY id FOR UPDATE;
  IF source.lines IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(i) ORDER BY i.id)
       FROM public."RefundItem" i WHERE i."refundId"=p_refund_id)
    OR EXISTS (SELECT FROM zone_internal.changes c WHERE c.seq>source.posted AND (
      (c.entity='Customer' AND c.ref=source.buyer) OR
      (c.entity='Invoice' AND (c.ref=invoice_id OR c.before_row->>'customerId'=source.buyer OR c.after_row->>'customerId'=source.buyer)) OR
      (c.entity='InvoiceItem' AND (c.before_row->>'invoiceId'=invoice_id OR c.after_row->>'invoiceId'=invoice_id)) OR
      (c.entity='Refund' AND (c.before_row->>'invoiceId'=invoice_id OR c.after_row->>'invoiceId'=invoice_id)) OR
      (c.entity='Transaction' AND c.ref=ANY(source.movements)) OR
      (c.entity='TransactionItem' AND (c.before_row->>'transactionId'=ANY(source.movements) OR c.after_row->>'transactionId'=ANY(source.movements)))
    )) THEN RETURN '{"error":"history_changed"}'; END IF;

  PERFORM set_config('zone.actor',p_actor,true), set_config('zone.note',explanation,true),
          set_config('zone.origin',coalesce(p_payload->>'origin',''),true);

  -- Check all later changes, even when recently replenished stock makes the
  -- current count look sufficient. Any exception rolls the entire block back.
  FOR units IN SELECT i."productId" AS product, sum(i.quantity)::integer AS returned,
      sum(CASE WHEN i.condition='NEW' THEN i.quantity ELSE 0 END)::integer AS restocked,
      sum(CASE WHEN i.condition='DEFECTIVE' THEN i.quantity ELSE 0 END)::integer AS defective
    FROM public."RefundItem" i WHERE i."refundId"=p_refund_id GROUP BY 1 ORDER BY 1
  LOOP
    PERFORM 1 FROM public."Product" WHERE id=units.product AND "totalRefunded">=units.returned
      AND "defectiveStock">=units.defective FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'stock_changed'; END IF;
    IF units.restocked>0 THEN
      PERFORM 1 FROM public."Inventory" WHERE "productId"=units.product AND "locationId"=source.warehouse
        AND quantity>=units.restocked FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'stock_changed'; END IF;
    END IF;
    IF EXISTS (SELECT FROM zone_internal.changes c WHERE c.seq>source.posted AND (
       (c.entity='Product' AND c.ref=units.product) OR
       (c.entity='Inventory' AND (c.before_row->>'productId'=units.product OR c.after_row->>'productId'=units.product)
         AND (c.before_row->>'locationId'=source.warehouse OR c.after_row->>'locationId'=source.warehouse))
    )) THEN RAISE EXCEPTION 'stock_changed'; END IF;
    UPDATE public."Product" SET "totalRefunded"="totalRefunded"-units.returned,
      "defectiveStock"="defectiveStock"-units.defective WHERE id=units.product;
    IF units.restocked>0 THEN
      UPDATE public."Inventory" SET quantity=quantity-units.restocked
        WHERE "productId"=units.product AND "locationId"=source.warehouse;
      IF NOT movement_written THEN
        INSERT INTO public."Transaction"(id,type,date,"fromLocationId","createdById",notes)
          VALUES(movement_id,'OUT',reviewed_at,source.warehouse,p_actor,'Reversal of refund #' || p_refund_id);
        movement_written := true;
      END IF;
      INSERT INTO public."TransactionItem"(id,"transactionId","productId",quantity)
        VALUES(gen_random_uuid()::text,movement_id,units.product,units.restocked);
    END IF;
  END LOOP;

  IF original."debtApplied">0 THEN
    UPDATE public."Customer" SET balance=balance+original."debtApplied","updatedAt"=reviewed_at WHERE id=source.buyer;
  END IF;
  result_data := jsonb_build_object('id',p_refund_id,'invoiceId',invoice_id,'restoredDebt',original."debtApplied",
    'payout',original."totalAmount"-original."debtApplied");
  INSERT INTO public."AuditLog"(id,"userId",action,details,reason,timestamp)
    VALUES(movement_id,p_actor,'ORDER_REFUND_REVERSED','Reversed refund #' || p_refund_id,
      (result_data || jsonb_build_object('reason',explanation,'payoutReviewed',true,'warehouse',source.warehouse,
        'receipt',source.receipt,'items',source.lines,'movements',source.movements,'origin',p_payload->>'origin',
        'products',(SELECT jsonb_object_agg(p.id,jsonb_build_object('name',p.name,'sku',p.sku))
          FROM public."Product" p JOIN public."RefundItem" i ON i."productId"=p.id WHERE i."refundId"=p_refund_id)))::text,reviewed_at);
  UPDATE zone_internal.refund_receipts SET reversed_by=p_actor, reversal=p_payload, result=result_data WHERE id=p_refund_id;
  -- Only active returns participate in availability, debt, revenue and FIFO.
  -- Exact original rows survive in both the private receipt and audit record.
  DELETE FROM public."RefundItem" WHERE "refundId"=p_refund_id;
  DELETE FROM public."Refund" WHERE id=p_refund_id;
  RETURN result_data;
EXCEPTION
  WHEN raise_exception THEN RETURN jsonb_build_object('error',SQLERRM);
  WHEN foreign_key_violation OR unique_violation OR numeric_value_out_of_range THEN RETURN '{"error":"history_changed"}';
END $$;
REVOKE ALL ON FUNCTION public.reverse_order_refund(text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reverse_order_refund(text,text,jsonb) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
