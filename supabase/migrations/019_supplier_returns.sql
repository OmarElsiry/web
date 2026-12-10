BEGIN;

-- Returns are supplier credits, not cash payments. They use a remaining-balance checkpoint.
DO $migration$
DECLARE
  signature text;
  definition text;
  old_kinds constant text := '(''SUPPLIER_SUPPLY'', ''SUPPLIER_PAYMENT'')';
  new_kinds constant text := '(''SUPPLIER_SUPPLY'', ''SUPPLIER_PAYMENT'', ''SUPPLIER_RETURN'')';
BEGIN
  FOREACH signature IN ARRAY ARRAY[
    'public.shift_supplier_order_balances(text,timestamp,numeric)',
    'public.post_supplier_order(text,text,jsonb,jsonb)',
    'public.correct_supplier_receipt(text,text,jsonb)',
    'public.record_supplier_ledger_entry(text,text,text,jsonb)'
  ] LOOP
    definition := pg_get_functiondef(signature::regprocedure);
    IF signature LIKE '%record_supplier_ledger_entry%' THEN
      -- Keep the existing RPC's two accepted input kinds.
      IF strpos(definition, 'WHERE action IN ' || old_kinds) = 0 THEN RAISE EXCEPTION 'Unexpected supplier posting clock'; END IF;
      EXECUTE replace(definition, 'WHERE action IN ' || old_kinds, 'WHERE action IN ' || new_kinds);
    ELSE
      IF strpos(definition, old_kinds) = 0 THEN RAISE EXCEPTION 'Unexpected supplier ledger function: %', signature; END IF;
      EXECUTE replace(definition, old_kinds, new_kinds);
    END IF;
  END LOOP;
END;
$migration$;

CREATE FUNCTION public.protect_supplier_receipt_with_returns()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF OLD.action <> 'SUPPLIER_SUPPLY' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  IF (TG_OP = 'DELETE' OR NEW.status IS DISTINCT FROM OLD.status
      OR public.read_order_audit_metadata(NEW.reason)->'totalAmount' IS DISTINCT FROM public.read_order_audit_metadata(OLD.reason)->'totalAmount'
      OR public.read_order_audit_metadata(NEW.reason)->'linePrices' IS DISTINCT FROM public.read_order_audit_metadata(OLD.reason)->'linePrices')
    AND EXISTS (SELECT 1 FROM public."AuditLog" AS returned WHERE returned.action = 'SUPPLIER_RETURN'
      AND returned.status AND public.read_order_audit_metadata(returned.reason)->>'receiptId' = OLD.id)
  THEN RAISE EXCEPTION 'receipt_has_supplier_returns'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER supplier_receipt_preserves_returns
BEFORE UPDATE OF reason, status OR DELETE ON public."AuditLog"
FOR EACH ROW WHEN (OLD.action = 'SUPPLIER_SUPPLY')
EXECUTE FUNCTION public.protect_supplier_receipt_with_returns();

-- Cancellation quotes must account for credits against later receipts on the same account.
DO $migration$
DECLARE
  definition text := pg_get_functiondef('public.cancel_supplier_receipt(text,text,text,boolean)'::regprocedure);
  old_kinds constant text := '(''SUPPLIER_PAYMENT'',''SUPPLIER_SUPPLY'')';
  new_kinds constant text := '(''SUPPLIER_PAYMENT'',''SUPPLIER_SUPPLY'',''SUPPLIER_RETURN'')';
  anchor constant text := 'total := (metadata->>''totalAmount'')::numeric;';
  guard constant text := $source$
  IF EXISTS (SELECT 1 FROM public."AuditLog" WHERE action = 'SUPPLIER_RETURN' AND status
    AND public.read_order_audit_metadata(reason)->>'receiptId' = p_id)
  THEN RETURN jsonb_build_object('error', 'receipt_has_supplier_returns'); END IF;
  $source$;
BEGIN
  IF strpos(definition, old_kinds) = 0 OR strpos(definition, anchor) = 0 THEN
    RAISE EXCEPTION 'Unexpected supplier cancellation definition';
  END IF;
  EXECUTE replace(replace(definition, old_kinds, new_kinds), anchor, guard || anchor);
  definition := pg_get_functiondef('public.withdraw_supplier_order(text)'::regprocedure);
  IF strpos(definition, 'original := entry.reason::jsonb;') = 0 THEN
    RAISE EXCEPTION 'Unexpected supplier withdrawal definition';
  END IF;
  EXECUTE replace(definition, 'original := entry.reason::jsonb;',
    guard || 'original := entry.reason::jsonb;');
END;
$migration$;

CREATE FUNCTION public.manage_supplier_return(p_actor text, p_receipt text, p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  entry public."AuditLog"%ROWTYPE;
  supplier public."Supplier"%ROWTYPE;
  receipt public."Transaction"%ROWTYPE;
  meta jsonb;
  available jsonb;
  items jsonb := p_payload->'items';
  amount numeric;
  applied_credit numeric;
  cash_recovery numeric;
  receipt_credit_left numeric;
  credit_limit numeric;
  quoted_version text;
  warehouse_name text;
  request_id text;
  audit_id text;
  movement_id text := gen_random_uuid()::text;
  posted timestamp;
  fingerprint text := md5(jsonb_build_array(p_receipt,p_payload)::text);
  previous_request public."AuditLog"%ROWTYPE;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public."User" AS actor WHERE actor.id = p_actor AND actor.role <> 'READ_ONLY'
      AND (actor.role = 'ROOT' OR COALESCE('movements' = ANY(actor.permissions), false)
        OR (COALESCE(cardinality(actor.permissions), 0) = 0 AND actor.role = 'ADMIN'))
  ) THEN RETURN jsonb_build_object('error', 'forbidden'); END IF;
  IF p_receipt IS NULL OR length(p_receipt) NOT BETWEEN 1 AND 150 THEN
    RETURN jsonb_build_object('error', 'order_missing');
  END IF;
  IF p_payload IS NOT NULL THEN
    request_id := p_payload->>'requestId';
    IF jsonb_typeof(p_payload) <> 'object' OR p_payload - ARRAY['requestId','version','amount','items','recoverOutside'] <> '{}'::jsonb
      OR COALESCE(request_id,'') !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
      OR COALESCE(p_payload->>'version','') !~ '^[a-f0-9]{32}$'
      OR jsonb_typeof(p_payload->'recoverOutside') IS DISTINCT FROM 'boolean'
      OR jsonb_typeof(items) IS DISTINCT FROM 'array' OR jsonb_typeof(p_payload->'amount') IS DISTINCT FROM 'number'
    THEN RETURN jsonb_build_object('error', 'invalid_supplier_return'); END IF;
    IF jsonb_array_length(items) NOT BETWEEN 1 AND 50 THEN RETURN jsonb_build_object('error', 'invalid_supplier_return'); END IF;

    audit_id := 'supplier-return:' || request_id;
    PERFORM pg_advisory_xact_lock(hashtextextended(audit_id, 0));
    SELECT * INTO previous_request FROM public."AuditLog" WHERE id = audit_id;
    IF FOUND THEN
      IF previous_request."userId" = p_actor AND previous_request.action = 'SUPPLIER_RETURN'
        AND public.read_order_audit_metadata(previous_request.reason)->>'fingerprint' = fingerprint
      THEN RETURN jsonb_build_object('id', audit_id); END IF;
      RETURN jsonb_build_object('error', 'invalid_supplier_return');
    END IF;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('order-draft:supplier:' || p_receipt, 0));

  SELECT * INTO entry FROM public."AuditLog" WHERE id=p_receipt AND action='SUPPLIER_SUPPLY' AND status;
  IF NOT FOUND THEN RETURN jsonb_build_object('error','order_missing'); END IF;
  meta := public.read_order_audit_metadata(entry.reason);
  SELECT * INTO supplier FROM public."Supplier" WHERE id=meta->>'supplierId' FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error','contact_missing'); END IF;
  SELECT * INTO entry FROM public."AuditLog" WHERE id=p_receipt AND action='SUPPLIER_SUPPLY' AND status FOR UPDATE NOWAIT;
  IF NOT FOUND THEN RETURN jsonb_build_object('error','order_missing'); END IF;
  meta := public.read_order_audit_metadata(entry.reason);
  IF meta->>'supplierId' IS DISTINCT FROM supplier.id OR jsonb_typeof(meta->'totalAmount') IS DISTINCT FROM 'number'
  THEN RETURN jsonb_build_object('error','invalid_supplier_return'); END IF;
  SELECT * INTO receipt FROM public."Transaction" WHERE id=meta->>'transactionId'
    AND type='IN' AND "supplierId"=supplier.id FOR UPDATE;
  IF NOT FOUND OR receipt."toLocationId" IS NULL THEN RETURN jsonb_build_object('error','receipt_movement_missing'); END IF;

  SELECT name INTO warehouse_name FROM public."Location" WHERE id=receipt."toLocationId";
  PERFORM 1 FROM public."Inventory" AS inv
  WHERE inv."locationId"=receipt."toLocationId" AND EXISTS (
    SELECT 1 FROM public."TransactionItem" AS line WHERE line."transactionId"=receipt.id AND line."productId"=inv."productId"
  ) ORDER BY inv."productId" FOR UPDATE;

  -- Pooled stock has no lot IDs. Attribute every later outbound unit of the SKU to
  -- this receipt for a conservative upper bound; replenishment cannot increase it.
  WITH original AS (
    SELECT "productId", sum(quantity) AS received
    FROM public."TransactionItem" WHERE "transactionId"=receipt.id GROUP BY "productId"
  ), outgoing AS (
    SELECT line."productId", sum(line.quantity) AS used
    FROM public."Transaction" AS movement
    JOIN public."TransactionItem" AS line ON line."transactionId"=movement.id
    JOIN original ON original."productId"=line."productId"
    WHERE movement."fromLocationId"=receipt."toLocationId" AND movement.type IN ('SALE','OUT','TRANSFER')
      AND movement.date >= least(entry.timestamp, receipt.date)
    GROUP BY line."productId"
  )
  SELECT COALESCE(jsonb_agg(jsonb_build_object('id', product.id, 'name', product.name, 'sku', product.sku,
    'received', original.received, 'stock', COALESCE(inv.quantity,0), 'revision', inv.revision,
    'available', greatest(0,least(COALESCE(inv.quantity,0),original.received-COALESCE(outgoing.used,0))))
    ORDER BY product.name, product.id),'[]'::jsonb)
  INTO available FROM original
  JOIN public."Product" AS product ON product.id=original."productId"
  LEFT JOIN public."Inventory" AS inv ON inv."productId"=product.id AND inv."locationId"=receipt."toLocationId"
  LEFT JOIN outgoing ON outgoing."productId"=product.id;
  IF jsonb_array_length(available)=0 THEN RETURN jsonb_build_object('error','receipt_movement_missing'); END IF;

  SELECT greatest(0,(meta->>'totalAmount')::numeric - COALESCE(sum((history.metadata->>'totalCredit')::numeric),0))
  INTO receipt_credit_left
  FROM public."AuditLog" AS returned
  CROSS JOIN LATERAL (SELECT public.read_order_audit_metadata(returned.reason) AS metadata) AS history
  WHERE returned.action='SUPPLIER_RETURN' AND returned.status AND history.metadata->>'receiptId'=p_receipt;
  credit_limit := greatest(0,least(supplier.balance,receipt_credit_left));
  quoted_version := md5(jsonb_build_array(entry.reason,receipt.id,supplier.balance,available,receipt_credit_left)::text);
  IF p_payload IS NULL THEN RETURN jsonb_build_object('version',quoted_version,'warehouse',warehouse_name,
    'balance',supplier.balance,'creditLimit',receipt_credit_left,'lines',available); END IF;
  IF p_payload->>'version' IS DISTINCT FROM quoted_version THEN RETURN jsonb_build_object('error','receipt_changed'); END IF;

  amount := round((p_payload->>'amount')::numeric,2);
  IF amount < .01 OR amount > receipt_credit_left THEN RETURN jsonb_build_object('error','supplier_return_credit_limit'); END IF;
  applied_credit := least(amount,credit_limit);
  cash_recovery := amount-applied_credit;
  IF cash_recovery > 0 AND p_payload->'recoverOutside' IS DISTINCT FROM 'true'::jsonb
  THEN RETURN jsonb_build_object('error','supplier_return_cash_acknowledgement'); END IF;
  IF (SELECT count(DISTINCT item->>'productId') FROM jsonb_array_elements(items) AS request(item)) <> jsonb_array_length(items)
    OR EXISTS (
      SELECT 1 FROM jsonb_array_elements(items) AS request(item)
      LEFT JOIN jsonb_array_elements(available) AS offered(line) ON line->>'id'=item->>'productId'
      WHERE line IS NULL OR jsonb_typeof(item->'quantity') IS DISTINCT FROM 'number'
        OR COALESCE(item->>'quantity','') !~ '^[0-9]{1,10}$'
        OR (item->>'quantity')::numeric NOT BETWEEN 1 AND (line->>'available')::numeric
    )
  THEN RETURN jsonb_build_object('error','invalid_supplier_return'); END IF;

  SELECT greatest(date_trunc('milliseconds', clock_timestamp() AT TIME ZONE 'UTC'), max(timestamp)+interval '1 millisecond')
  INTO posted FROM public."AuditLog"
  WHERE action IN ('SUPPLIER_SUPPLY','SUPPLIER_PAYMENT','SUPPLIER_RETURN')
    AND public.read_order_audit_metadata(reason)->>'supplierId'=supplier.id;

  -- Stock movement, supplier credit and retry identity commit together.
  PERFORM public.apply_order_stock(receipt."toLocationId",items,-1);
  INSERT INTO public."Transaction"(id,type,date,"fromLocationId","supplierId",notes,"createdById")
  VALUES (movement_id,'OUT',posted,receipt."toLocationId",supplier.id,'Supplier return · ' || p_receipt,p_actor);
  INSERT INTO public."TransactionItem"(id,"transactionId","productId",quantity)
  SELECT gen_random_uuid()::text,movement_id,item->>'productId',(item->>'quantity')::integer
  FROM jsonb_array_elements(items) AS request(item);
  UPDATE public."Supplier" SET balance = supplier.balance-applied_credit,"updatedAt"=posted WHERE id=supplier.id;
  INSERT INTO public."AuditLog"(id,"userId",action,details,reason,timestamp)
  VALUES (audit_id,p_actor,'SUPPLIER_RETURN',format('مرتجع مورد: %s | خصم من المستحق: %s | يُسترد خارج النظام: %s',supplier.name,applied_credit,cash_recovery),
    jsonb_build_object('kind','SUPPLIER_RETURN','entryId',audit_id,'supplierId',supplier.id,'supplierName',supplier.name,
      'receiptId',p_receipt,'totalCredit',amount,'creditAmount',applied_credit,'cashRecovery',cash_recovery,'previousBalance',supplier.balance,'remainingBalance',supplier.balance-applied_credit,
      'transactionId',movement_id,'items',items,'fingerprint',fingerprint)::text,posted);
  RETURN jsonb_build_object('id',audit_id);
EXCEPTION
  WHEN raise_exception THEN RETURN jsonb_build_object('error',SQLERRM);
  WHEN lock_not_available OR deadlock_detected THEN RETURN jsonb_build_object('error','ledger_changed');
END;
$$;

REVOKE ALL ON FUNCTION public.manage_supplier_return(text,text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.manage_supplier_return(text,text,jsonb) TO service_role;
NOTIFY pgrst, 'reload schema';

COMMIT;
