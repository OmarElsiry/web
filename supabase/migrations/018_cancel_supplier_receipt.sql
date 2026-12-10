BEGIN;

CREATE FUNCTION public.cancel_supplier_receipt(p_actor text, p_id text, p_version text, p_payment_acknowledged boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  entry public."AuditLog"%ROWTYPE;
  supplier public."Supplier"%ROWTYPE;
  movement public."Transaction"%ROWTYPE;
  metadata jsonb;
  draft_id text := 'order-draft:supplier:' || p_id;
  draft_action text;
  previous_cancellation jsonb;
  total numeric;
  paid numeric;
  debt numeric;
  stock jsonb := '[]'::jsonb;
  warehouse_name text;
  checkpoint jsonb := '[]'::jsonb;
  blocker text;
  version text;
  result jsonb;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public."User" AS actor WHERE actor.id = p_actor AND actor.role <> 'READ_ONLY'
      AND (actor.role = 'ROOT' OR COALESCE('movements' = ANY(actor.permissions), false)
        OR (COALESCE(cardinality(actor.permissions), 0) = 0 AND actor.role = 'ADMIN'))
  ) THEN RETURN jsonb_build_object('error', 'forbidden'); END IF;
  IF p_id IS NULL OR length(p_id) NOT BETWEEN 1 AND 150 THEN
    RETURN jsonb_build_object('error', 'order_missing');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(draft_id, 0));
  -- Match the original receipt writer's request lock so retries cannot resurrect a cancellation.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_id, 0));
  SELECT action, public.read_order_audit_metadata(reason) INTO draft_action, previous_cancellation
  FROM public."AuditLog" WHERE id = draft_id;
  IF draft_action = 'ORDER_EDIT_DISCARDED' AND p_version IS NOT NULL
    AND previous_cancellation->>'cancellationVersion' = p_version
  THEN RETURN jsonb_build_object('id', p_id); END IF;
  IF draft_action = 'ORDER_EDIT_DRAFT' THEN RETURN jsonb_build_object('error', 'invoice_edit_in_progress'); END IF;
  IF draft_action IS NOT NULL THEN RETURN jsonb_build_object('error', 'order_missing'); END IF;

  SELECT * INTO entry FROM public."AuditLog" WHERE id = p_id AND action = 'SUPPLIER_SUPPLY' AND status;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'order_missing'); END IF;
  metadata := public.read_order_audit_metadata(entry.reason);
  SELECT * INTO supplier FROM public."Supplier" WHERE id = metadata->>'supplierId' FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'contact_missing'); END IF;
  SELECT * INTO entry FROM public."AuditLog" WHERE id = p_id AND action = 'SUPPLIER_SUPPLY' AND status FOR UPDATE NOWAIT;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'order_missing'); END IF;
  metadata := public.read_order_audit_metadata(entry.reason);
  IF metadata->>'supplierId' IS DISTINCT FROM supplier.id
    OR jsonb_typeof(metadata->'totalAmount') IS DISTINCT FROM 'number'
    OR jsonb_typeof(metadata->'amountPaid') IS DISTINCT FROM 'number'
  THEN RETURN jsonb_build_object('error', 'invalid_order'); END IF;
  total := (metadata->>'totalAmount')::numeric;
  paid := (metadata->>'amountPaid')::numeric;
  debt := total - paid;
  IF paid < 0 OR debt < 0 THEN RETURN jsonb_build_object('error', 'invalid_order'); END IF;

  IF metadata->>'transactionId' IS NOT NULL THEN
    SELECT * INTO movement FROM public."Transaction"
    WHERE id = metadata->>'transactionId' AND type = 'IN' AND "supplierId" = supplier.id FOR UPDATE;
    IF NOT FOUND OR movement."toLocationId" IS NULL
      OR NOT EXISTS (SELECT 1 FROM public."TransactionItem" WHERE "transactionId" = movement.id)
      OR EXISTS (SELECT 1 FROM public."TransactionItem" WHERE "transactionId" = movement.id AND quantity <= 0)
    THEN RETURN jsonb_build_object('error', 'receipt_movement_missing'); END IF;

    SELECT name INTO warehouse_name FROM public."Location" WHERE id = movement."toLocationId";
    -- Lock inventory before taking the snapshot and checking outgoing movements.
    PERFORM 1 FROM public."Inventory" AS inv
    WHERE inv."locationId" = movement."toLocationId" AND EXISTS (
      SELECT 1 FROM public."TransactionItem" AS line WHERE line."transactionId" = movement.id AND line."productId" = inv."productId"
    )
    ORDER BY inv."productId" FOR UPDATE;

    SELECT jsonb_agg(jsonb_build_object('id', product.id, 'name', product.name, 'sku', product.sku,
      'quantity', line.quantity, 'before', COALESCE(inv.quantity, 0), 'after', COALESCE(inv.quantity, 0) - line.quantity,
      'revision', inv.revision) ORDER BY product.name, product.id)
    INTO stock
    FROM (
      SELECT "productId" AS product_id, sum(quantity) AS quantity FROM public."TransactionItem"
      WHERE "transactionId" = movement.id GROUP BY "productId"
    ) AS line
    JOIN public."Product" AS product ON product.id = line.product_id
    LEFT JOIN public."Inventory" AS inv ON inv."productId" = product.id AND inv."locationId" = movement."toLocationId";

    IF EXISTS (SELECT 1 FROM jsonb_array_elements(stock) AS line WHERE (line->>'after')::numeric < 0) THEN
      blocker := 'insufficient_stock';
    ELSIF EXISTS (
      SELECT 1 FROM public."Transaction" AS outbound
      JOIN public."TransactionItem" AS lines ON lines."transactionId" = outbound.id
      WHERE outbound."fromLocationId" = movement."toLocationId" AND outbound.type IN ('SALE', 'OUT', 'TRANSFER')
        AND outbound.date >= least(entry.timestamp, movement.date)
        AND EXISTS (SELECT 1 FROM jsonb_array_elements(stock) AS line WHERE line->>'id' = lines."productId")
    ) THEN
      -- Inventory is pooled by SKU, so later replenishment does not establish item provenance.
      blocker := 'supplier_receipt_stock_used';
    END IF;
  END IF;

  IF debt > 0 THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object('id', later.id, 'at', later.timestamp,
      'before', public.read_order_audit_metadata(later.reason)->'previousBalance',
      'after', public.read_order_audit_metadata(later.reason)->(
        CASE WHEN later.action = 'SUPPLIER_PAYMENT' THEN 'remainingBalance' ELSE 'newBalance' END
      )) ORDER BY later.timestamp, later.id), '[]'::jsonb)
    INTO checkpoint FROM public."AuditLog" AS later
    WHERE later.status AND later.action IN ('SUPPLIER_PAYMENT','SUPPLIER_SUPPLY') AND later.id <> p_id
      AND later.timestamp >= entry.timestamp AND public.read_order_audit_metadata(later.reason)->>'supplierId' = supplier.id;

    IF blocker IS NULL AND (supplier.balance < debt
      OR jsonb_typeof(metadata->'newBalance') IS DISTINCT FROM 'number'
      OR (metadata->>'newBalance')::numeric < debt
      OR EXISTS (SELECT 1 FROM jsonb_array_elements(checkpoint) AS point
        WHERE (point->>'at')::timestamp = entry.timestamp
          OR jsonb_typeof(point->'before') IS DISTINCT FROM 'number'
          OR jsonb_typeof(point->'after') IS DISTINCT FROM 'number'
          OR (point->>'before')::numeric < debt OR (point->>'after')::numeric < debt))
    THEN blocker := 'supplier_history_conflict'; END IF;
  END IF;

  version := md5(jsonb_build_array(entry.reason, supplier.balance, movement.id, stock, checkpoint, blocker)::text);
  IF p_version IS NULL THEN
    RETURN jsonb_build_object('version', version, 'totalAmount', total, 'amountPaid', paid,
      'balanceBefore', supplier.balance, 'balanceAfter', supplier.balance - debt, 'warehouse', warehouse_name,
      'stock', stock, 'blocker', blocker);
  END IF;
  IF p_version IS DISTINCT FROM version THEN RETURN jsonb_build_object('error', 'receipt_changed'); END IF;
  IF blocker IS NOT NULL THEN RETURN jsonb_build_object('error', blocker); END IF;
  IF paid > 0 AND p_payment_acknowledged IS DISTINCT FROM true THEN
    RETURN jsonb_build_object('error', 'supplier_cancel_acknowledgement');
  END IF;

  result := public.manage_order_draft(p_actor, 'supplier', p_id, 'begin', NULL);
  IF result ? 'error' THEN RETURN result; END IF;
  result := public.manage_order_draft(p_actor, 'supplier', p_id, 'discard', NULL);
  IF result->>'id' IS DISTINCT FROM p_id THEN RAISE EXCEPTION 'save_failed'; END IF;
  UPDATE public."AuditLog" SET reason = (reason::jsonb || jsonb_build_object(
    'cancellationVersion', version, 'paymentAcknowledged', paid > 0))::text WHERE id = draft_id;
  INSERT INTO public."AuditLog"(id, "userId", action, details, reason, status, timestamp)
  VALUES (entry.id, entry."userId", entry.action, entry.details, entry.reason, false, entry.timestamp);
  RETURN result;
EXCEPTION
  WHEN raise_exception THEN RETURN jsonb_build_object('error', SQLERRM);
  WHEN lock_not_available OR deadlock_detected THEN RETURN jsonb_build_object('error', 'ledger_changed');
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_supplier_receipt(text,text,text,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_supplier_receipt(text,text,text,boolean) TO service_role;
NOTIFY pgrst, 'reload schema';

COMMIT;
