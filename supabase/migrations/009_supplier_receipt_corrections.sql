BEGIN;

CREATE OR REPLACE FUNCTION public.correct_supplier_receipt(p_actor text, p_entry_id text, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  entry public."AuditLog"%ROWTYPE;
  supplier public."Supplier"%ROWTYPE;
  metadata jsonb;
  supplier_id text;
  items jsonb;
  snapshot jsonb;
  current_version text;
  price_changes jsonb;
  next_prices jsonb;
  previous_prices jsonb;
  old_total numeric;
  new_total numeric;
  paid numeric;
  difference numeric;
  new_name text := NULLIF(btrim(p_payload->>'name'), '');
  new_phone text := NULLIF(btrim(p_payload->>'phone'), '');
  changed_at timestamp := timezone('UTC', clock_timestamp());
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public."User" AS actor WHERE id = p_actor AND actor.role <> 'READ_ONLY' AND (
      actor.role = 'ROOT'
      OR COALESCE('movements' = ANY(actor.permissions), false)
      OR (COALESCE(cardinality(actor.permissions), 0) = 0 AND actor.role = 'ADMIN')
    )
  ) THEN RETURN jsonb_build_object('error', 'forbidden'); END IF;

  SELECT * INTO entry FROM public."AuditLog"
  WHERE id = p_entry_id AND action = 'SUPPLIER_SUPPLY' AND status;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'order_missing'); END IF;
  supplier_id := public.read_order_audit_metadata(entry.reason)->>'supplierId';

  IF p_payload IS NULL THEN
    SELECT * INTO supplier FROM public."Supplier" WHERE id = supplier_id;
  ELSE
    SELECT * INTO supplier FROM public."Supplier" WHERE id = supplier_id FOR UPDATE;
  END IF;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'contact_missing'); END IF;

  IF p_payload IS NOT NULL THEN
    -- A withdrawal may already hold this entry while waiting for the supplier lock.
    -- Fail fast in that case so both operations can finish without a lock cycle.
    SELECT * INTO entry FROM public."AuditLog"
    WHERE id = p_entry_id AND action = 'SUPPLIER_SUPPLY' AND status FOR UPDATE NOWAIT;
    IF NOT FOUND THEN RETURN jsonb_build_object('error', 'order_missing'); END IF;
  END IF;

  metadata := public.read_order_audit_metadata(entry.reason);
  IF metadata->>'supplierId' IS DISTINCT FROM supplier.id
    OR jsonb_typeof(metadata->'totalAmount') IS DISTINCT FROM 'number'
    OR jsonb_typeof(metadata->'amountPaid') IS DISTINCT FROM 'number'
  THEN RETURN jsonb_build_object('error', 'invalid_order'); END IF;

  old_total := (metadata->>'totalAmount')::numeric;
  paid := (metadata->>'amountPaid')::numeric;

  -- Read posted receipt quantities from its movement. Multiple lines for one SKU share a price.
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'productId', product.id, 'name', product.name, 'sku', product.sku,
    'quantity', stock.quantity, 'unitPrice', price.unit_price
  ) ORDER BY product.id), '[]'::jsonb)
  INTO items
  FROM (
    SELECT line."productId", sum(line.quantity) AS quantity
    FROM public."Transaction" AS movement
    JOIN public."TransactionItem" AS line ON line."transactionId" = movement.id
    WHERE movement.id = metadata->>'transactionId' AND movement."supplierId" = supplier.id AND movement.type = 'IN'
    GROUP BY line."productId"
  ) AS stock
  JOIN public."Product" AS product ON product.id = stock."productId"
  LEFT JOIN LATERAL (
    SELECT (saved->>'price')::numeric AS unit_price
    FROM jsonb_array_elements(COALESCE(metadata->'linePrices', '[]'::jsonb)) AS prices(saved)
    WHERE saved->>'productId' = product.id LIMIT 1
  ) AS price ON true;

  snapshot := jsonb_build_object(
    'name', supplier.name, 'phone', supplier.phone, 'totalAmount', old_total, 'amountPaid', paid, 'items', items
  );
  current_version := md5((snapshot || jsonb_build_object('receiptId', p_entry_id))::text);
  IF p_payload IS NULL THEN
    RETURN snapshot || jsonb_build_object(
      'version', current_version, 'date', COALESCE(metadata->>'supplyDate', to_char(entry.timestamp, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
    );
  END IF;

  IF p_payload->>'version' IS DISTINCT FROM current_version THEN
    RETURN jsonb_build_object('error', 'receipt_changed');
  END IF;
  price_changes := p_payload->'prices';
  new_total := round((p_payload->>'totalAmount')::numeric, 2);
  IF jsonb_typeof(p_payload) IS DISTINCT FROM 'object'
    OR p_payload - ARRAY['version', 'name', 'phone', 'totalAmount', 'prices'] <> '{}'::jsonb
    OR new_name IS NULL OR char_length(new_name) > 140 OR char_length(new_phone) > 60
    OR COALESCE(new_total, 0) NOT BETWEEN 0.01 AND 1000000000000
    OR jsonb_typeof(price_changes) IS DISTINCT FROM 'array'
  THEN RETURN jsonb_build_object('error', 'invalid_order'); END IF;

  IF jsonb_array_length(price_changes) > 50 OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(price_changes) AS prices(change)
    WHERE jsonb_typeof(change) IS DISTINCT FROM 'object'
      OR change - ARRAY['productId', 'unitPrice'] <> '{}'::jsonb
      OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(items) AS lines(item) WHERE item->>'productId' = change->>'productId')
      OR COALESCE(jsonb_typeof(change->'unitPrice'), '') NOT IN ('null', 'number')
      OR COALESCE((change->>'unitPrice')::numeric, 0) NOT BETWEEN 0 AND 1000000000000
  ) OR (SELECT count(DISTINCT change->>'productId') FROM jsonb_array_elements(price_changes) AS prices(change))
       <> jsonb_array_length(price_changes)
  THEN RETURN jsonb_build_object('error', 'invalid_order'); END IF;

  difference := new_total - old_total;
  IF difference <> 0 AND (new_total < paid OR supplier.balance + difference < 0) THEN
    RETURN jsonb_build_object('error', 'receipt_already_paid');
  END IF;
  IF difference > 0 AND supplier.balance + difference > 1000000000000 THEN
    RETURN jsonb_build_object('error', 'balance_limit');
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('productId', item->>'productId', 'price', item->'unitPrice') ORDER BY item->>'productId'), '[]'::jsonb),
    COALESCE(jsonb_agg(jsonb_build_object(
      'productId', item->>'productId', 'price', CASE WHEN change IS NULL THEN item->'unitPrice' ELSE change->'unitPrice' END
    ) ORDER BY item->>'productId'), '[]'::jsonb)
  INTO previous_prices, next_prices
  FROM jsonb_array_elements(items) AS lines(item)
  LEFT JOIN jsonb_array_elements(price_changes) AS prices(change) ON change->>'productId' = item->>'productId';

  IF difference = 0 AND previous_prices = next_prices AND new_name = supplier.name
    AND new_phone IS NOT DISTINCT FROM supplier.phone AND new_name = metadata->>'supplierName'
  THEN RETURN jsonb_build_object('id', p_entry_id); END IF;

  IF difference <> 0 THEN
    -- Prelock later ledger rows without waiting for a concurrent withdrawal.
    PERFORM 1 FROM public."AuditLog" AS later
    WHERE later.action IN ('SUPPLIER_SUPPLY', 'SUPPLIER_PAYMENT') AND later.status AND later.timestamp > entry.timestamp
      AND public.read_order_audit_metadata(later.reason)->>'supplierId' = supplier.id
    FOR UPDATE NOWAIT;
  END IF;

  UPDATE public."Supplier"
  SET name = new_name, phone = new_phone, balance = balance + difference, "updatedAt" = changed_at
  WHERE id = supplier.id;

  IF difference <> 0 THEN
    metadata := metadata || jsonb_build_object(
      'totalAmount', new_total, 'unpaidAmount', new_total - paid,
      'newBalance', COALESCE((metadata->>'newBalance')::numeric,
        COALESCE((metadata->>'previousBalance')::numeric, 0) + old_total - paid) + difference,
      'settlementMode', CASE WHEN new_total = paid THEN 'FULL' WHEN paid = 0 THEN 'UNPAID' ELSE 'PARTIAL' END
    );
    PERFORM public.shift_supplier_order_balances(supplier.id, entry.timestamp, difference);
  END IF;

  metadata := metadata || jsonb_build_object('supplierName', new_name, 'linePrices', next_prices);
  UPDATE public."AuditLog" SET
    reason = metadata::text,
    details = format('توريد بضاعة من مورد: %s | الإجمالي: %s | المدفوع: %s | المتبقي: %s',
      new_name, new_total, paid, new_total - paid)
  WHERE id = p_entry_id;
  INSERT INTO public."AuditLog" (id, "userId", action, details, reason, timestamp)
  VALUES (gen_random_uuid()::text, p_actor, 'SUPPLIER_RECEIPT_CORRECTED',
    format('تصحيح بيانات توريد %s | الإجمالي: %s → %s', p_entry_id, old_total, new_total),
    jsonb_build_object('entryId', p_entry_id, 'previousTotal', old_total, 'newTotal', new_total,
      'unitPricesChanged', previous_prices <> next_prices)::text, changed_at);

  RETURN jsonb_build_object('id', p_entry_id);
EXCEPTION
  WHEN lock_not_available OR deadlock_detected THEN RETURN jsonb_build_object('error', 'receipt_changed');
  WHEN numeric_value_out_of_range OR invalid_text_representation THEN RETURN jsonb_build_object('error', 'invalid_order');
END;
$$;

REVOKE ALL ON FUNCTION public.correct_supplier_receipt(text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.correct_supplier_receipt(text, text, jsonb) TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
