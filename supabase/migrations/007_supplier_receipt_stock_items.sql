BEGIN;

CREATE FUNCTION public.record_supplier_stock_receipt(
  p_actor_id text,
  p_entry_id text,
  p_kind text,
  p_payload jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  stock jsonb := p_payload->'stock';
  items jsonb := stock->'items';
  location_id text := NULLIF(stock->>'locationId', '');
  item jsonb;
  new_product jsonb;
  product_id text;
  category_id text;
  category_name text;
  stock_quantity integer;
  transaction_id text := gen_random_uuid()::text;
  receipt jsonb;
  violated_constraint text;
BEGIN
  IF p_kind IS DISTINCT FROM 'SUPPLIER_SUPPLY'
    OR num_nonnulls(p_payload->>'productId', p_payload->>'locationId', p_payload->>'quantity') <> 0
    OR jsonb_typeof(items) IS DISTINCT FROM 'array'
  THEN
    RETURN jsonb_build_object('error', 'invalid_entry');
  END IF;
  IF jsonb_array_length(items) NOT BETWEEN 1 AND 50 THEN
    RETURN jsonb_build_object('error', 'invalid_entry');
  END IF;

  IF EXISTS (SELECT 1 FROM jsonb_array_elements(items) AS line(item) WHERE line.item ? 'newProduct')
    AND NOT EXISTS (
      SELECT 1 FROM public."User" AS actor
      WHERE actor.id = p_actor_id AND (
        actor.role = 'ROOT' OR 'products' = ANY(actor.permissions)
        OR (actor.role = 'ADMIN' AND COALESCE(cardinality(actor.permissions), 0) = 0)
      )
    )
  THEN
    RETURN jsonb_build_object('error', 'catalog_forbidden');
  END IF;

  -- Use the existing ledger's authorization, balance locking, and idempotency.
  -- The stock data stays in the payload so it is included in the request fingerprint.
  receipt := public.record_supplier_ledger_entry(p_actor_id, p_entry_id, p_kind, p_payload);
  IF receipt ? 'error' OR receipt->>'transactionId' IS NOT NULL THEN
    RETURN receipt;
  END IF;

  IF location_id IS NULL THEN
    -- First receipt after an empty setup or reset.
    PERFORM pg_advisory_xact_lock(hashtextextended('supplier-receipt-main-warehouse', 0));
    SELECT id INTO location_id FROM public."Location"
    WHERE type = 'WAREHOUSE' ORDER BY name, id LIMIT 1;
    IF NOT FOUND THEN
      INSERT INTO public."Location" (id, name, type)
      VALUES (gen_random_uuid()::text, 'Main Warehouse', 'WAREHOUSE')
      RETURNING id INTO location_id;
    END IF;
  END IF;

  INSERT INTO public."Transaction"
    (id, type, "supplierId", "toLocationId", date, notes, "createdById")
  VALUES (
    transaction_id, 'IN', receipt->>'supplierId', location_id,
    COALESCE((receipt->>'supplyDate')::timestamptz AT TIME ZONE 'UTC', clock_timestamp() AT TIME ZONE 'UTC'),
    COALESCE(NULLIF(receipt->>'itemsSummary', ''), NULLIF(receipt->>'notes', ''), 'توريد بضاعة من ' || (receipt->>'supplierName')),
    p_actor_id
  );

  FOR item IN
    SELECT line.item FROM jsonb_array_elements(items) AS line(item)
    ORDER BY line.item->>'productId', line.item#>>'{newProduct,sku}'
  LOOP
    stock_quantity := (item->>'quantity')::integer;
    IF stock_quantity IS NULL OR stock_quantity <= 0 THEN
      RAISE check_violation USING MESSAGE = 'Invalid stock quantity';
    END IF;

    product_id := NULLIF(item->>'productId', '');
    new_product := item->'newProduct';
    IF num_nonnulls(product_id, new_product) <> 1 THEN
      RAISE check_violation USING MESSAGE = 'Select or create one product per receipt line';
    END IF;

    IF new_product IS NOT NULL THEN
      category_name := NULLIF(btrim(new_product->>'newCategoryName'), '');
      category_id := NULLIF(new_product->>'categoryId', '');
      IF num_nonnulls(category_name, category_id) <> 1
        OR char_length(category_name) > 120
        OR COALESCE(char_length(btrim(new_product->>'name')), 0) NOT BETWEEN 1 AND 200
        OR COALESCE(char_length(btrim(new_product->>'sku')), 0) NOT BETWEEN 1 AND 80
        OR COALESCE((new_product->>'costPrice')::numeric, -1) NOT BETWEEN 0 AND 1000000000000
        OR COALESCE((new_product->>'baseSellingPrice')::numeric, -1) NOT BETWEEN 0 AND 1000000000000
      THEN
        RAISE check_violation USING MESSAGE = 'Invalid product details';
      END IF;
      IF category_name IS NOT NULL THEN
        INSERT INTO public."Category" (id, name)
        VALUES (gen_random_uuid()::text, category_name)
        ON CONFLICT (name) DO NOTHING;
        SELECT id INTO category_id FROM public."Category" WHERE name = category_name;
      END IF;
      INSERT INTO public."Product" (id, name, sku, "categoryId", "costPrice", "baseSellingPrice")
      VALUES (
        gen_random_uuid()::text, btrim(new_product->>'name'), btrim(new_product->>'sku'),
        category_id, (new_product->>'costPrice')::numeric, (new_product->>'baseSellingPrice')::numeric
      )
      RETURNING id INTO product_id;
    END IF;

    INSERT INTO public."TransactionItem" (id, "transactionId", "productId", quantity)
    VALUES (gen_random_uuid()::text, transaction_id, product_id, stock_quantity);

    INSERT INTO public."Inventory" AS inventory (id, "productId", "locationId", quantity)
    VALUES (gen_random_uuid()::text, product_id, location_id, stock_quantity)
    ON CONFLICT ("productId", "locationId") DO UPDATE
    SET quantity = inventory.quantity + EXCLUDED.quantity;
  END LOOP;

  receipt := receipt || jsonb_build_object('transactionId', transaction_id);
  UPDATE public."AuditLog" SET reason = receipt::text WHERE id = p_entry_id;
  RETURN receipt;
EXCEPTION
  -- PL/pgSQL rolls back this block, including the nested ledger write, before handling errors.
  WHEN unique_violation THEN
    GET STACKED DIAGNOSTICS violated_constraint = CONSTRAINT_NAME;
    IF violated_constraint = 'Product_sku_key' THEN
      RETURN jsonb_build_object('error', 'duplicate_sku');
    END IF;
    RAISE;
  WHEN foreign_key_violation OR check_violation OR numeric_value_out_of_range OR invalid_text_representation THEN
    RETURN jsonb_build_object('error', 'invalid_stock');
END;
$$;

REVOKE ALL ON FUNCTION public.record_supplier_stock_receipt(text, text, text, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_supplier_stock_receipt(text, text, text, jsonb)
  TO service_role;

COMMIT;
