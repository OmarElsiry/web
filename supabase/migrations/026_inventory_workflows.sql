BEGIN;

SET LOCAL lock_timeout = '5s';

ALTER TABLE public."Product"
  ADD COLUMN IF NOT EXISTS "lowStockThreshold" integer NOT NULL DEFAULT 10
  CHECK ("lowStockThreshold" >= 0);

-- A direct receipt has no supplier or payable. Use the movement itself as the
-- idempotency record so that a reset also clears the request history.
CREATE FUNCTION public.receive_direct_stock(
  p_actor text, p_request uuid, p_product text, p_quantity integer, p_notes text
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  movement_id text := 'incoming:' || p_request::text;
  warehouse_id text;
  notes_text text := nullif(btrim(p_notes), '');
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public."User" AS actor
    WHERE actor.id = p_actor AND actor.role <> 'READ_ONLY' AND (
      actor.role = 'ROOT' OR 'movements' = ANY(actor.permissions)
      OR (actor.role = 'ADMIN' AND COALESCE(cardinality(actor.permissions), 0) = 0)
    )
  ) THEN RETURN jsonb_build_object('error', 'forbidden'); END IF;
  IF p_request IS NULL OR p_product IS NULL OR p_quantity IS NULL OR p_quantity < 1 OR length(p_notes) > 500
    THEN RETURN jsonb_build_object('error', 'invalid_incoming'); END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(movement_id, 0));
  IF EXISTS (SELECT 1 FROM public."Transaction" WHERE id = movement_id) THEN
    IF EXISTS (
      SELECT 1 FROM public."Transaction" t JOIN public."TransactionItem" i ON i."transactionId" = t.id
      WHERE t.id = movement_id AND t."createdById" = p_actor AND t.type = 'IN' AND t."supplierId" IS NULL
        AND t.notes IS NOT DISTINCT FROM notes_text AND i."productId" = p_product AND i.quantity = p_quantity
    ) THEN RETURN jsonb_build_object('id', movement_id); END IF;
    RETURN jsonb_build_object('error', 'incoming_request_conflict');
  END IF;

  PERFORM set_config('zone.actor', p_actor, true);
  PERFORM 1 FROM public."Product" WHERE id = p_product AND "archivedAt" IS NULL FOR SHARE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'invalid_product'); END IF;
  SELECT id INTO warehouse_id FROM public."Location" WHERE type = 'WAREHOUSE' ORDER BY name, id LIMIT 1;
  IF warehouse_id IS NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('supplier-receipt-main-warehouse', 0));
    SELECT id INTO warehouse_id FROM public."Location" WHERE type = 'WAREHOUSE' ORDER BY name, id LIMIT 1;
    IF warehouse_id IS NULL THEN
      INSERT INTO public."Location"(id, name, type) VALUES (gen_random_uuid()::text, 'Main Warehouse', 'WAREHOUSE')
      RETURNING id INTO warehouse_id;
    END IF;
  END IF;

  INSERT INTO public."Transaction" (id, type, notes, "toLocationId", "createdById")
  VALUES (movement_id, 'IN', notes_text, warehouse_id, p_actor);
  INSERT INTO public."TransactionItem" (id, "transactionId", "productId", quantity)
  VALUES (gen_random_uuid()::text, movement_id, p_product, p_quantity);
  INSERT INTO public."Inventory" AS stock (id, "productId", "locationId", quantity)
  VALUES (gen_random_uuid()::text, p_product, warehouse_id, p_quantity)
  ON CONFLICT ("productId", "locationId") DO UPDATE SET quantity = stock.quantity + EXCLUDED.quantity;
  INSERT INTO public."AuditLog" (id, "userId", action, details, reason)
  VALUES (gen_random_uuid()::text, p_actor, 'DIRECT_STOCK_IN', movement_id,
          jsonb_build_object('productId', p_product, 'warehouseId', warehouse_id, 'quantity', p_quantity)::text);
  RETURN jsonb_build_object('id', movement_id);
END;
$$;

-- NULL token is a read-only preview. Recompute the exact same decimal amounts
-- under a write lock on confirmation. Never accept client-supplied prices.
CREATE FUNCTION public.bulk_product_prices(
  p_actor text, p_percent numeric, p_tier text, p_token text
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  factor numeric := 1 + p_percent / 100;
  changes jsonb;
  preview_token text;
  affected integer;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public."User" AS actor
    WHERE actor.id = p_actor AND actor.role <> 'READ_ONLY' AND (
      actor.role = 'ROOT' OR 'products' = ANY(actor.permissions)
      OR (actor.role = 'ADMIN' AND COALESCE(cardinality(actor.permissions), 0) = 0)
    )
  ) THEN RETURN jsonb_build_object('error', 'forbidden'); END IF;
  IF p_percent IS NULL OR p_percent = 0 OR p_percent NOT BETWEEN -100 AND 500
    OR p_tier IS NULL OR p_tier NOT IN ('ALL', 'BASE')
    THEN RETURN jsonb_build_object('error', 'invalid_prices'); END IF;
  IF p_token IS NOT NULL THEN
    LOCK TABLE public."Product" IN SHARE ROW EXCLUSIVE MODE;
  END IF;

  WITH prices AS (
    SELECT id, name, sku,
      ARRAY["baseSellingPrice", "retailPrice", "lowestRetailPrice", "wholesalePrice", "lowestWholesalePrice"] AS old_prices
    FROM public."Product" WHERE "archivedAt" IS NULL
  ), adjusted AS (
    SELECT *, ARRAY(
      SELECT CASE WHEN tier_no = 1 OR p_tier = 'ALL' THEN greatest(0, round(price * factor, 2)) ELSE price END
      FROM unnest(old_prices) WITH ORDINALITY AS tier(price, tier_no) ORDER BY tier_no
    ) AS new_prices
    FROM prices
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', id, 'name', name, 'sku', sku, 'previous', old_prices, 'next', new_prices
  ) ORDER BY name, id), '[]'::jsonb)
  INTO changes FROM adjusted WHERE old_prices IS DISTINCT FROM new_prices;

  preview_token := md5(jsonb_build_array(p_actor, p_percent, p_tier, changes)::text);
  IF p_token IS NULL THEN
    RETURN jsonb_build_object('token', preview_token, 'changes', changes);
  END IF;
  IF p_token <> preview_token OR jsonb_array_length(changes) = 0
    THEN RETURN jsonb_build_object('error', 'stale_prices'); END IF;

  PERFORM set_config('zone.actor', p_actor, true);
  UPDATE public."Product" AS p SET
    "baseSellingPrice" = item.next[1],
    "retailPrice" = item.next[2],
    "lowestRetailPrice" = item.next[3],
    "wholesalePrice" = item.next[4],
    "lowestWholesalePrice" = item.next[5]
  FROM jsonb_to_recordset(changes) AS item(id text, next numeric[])
  WHERE p.id = item.id AND p."archivedAt" IS NULL;
  GET DIAGNOSTICS affected = ROW_COUNT;
  IF affected <> jsonb_array_length(changes) THEN RAISE EXCEPTION 'stale_prices'; END IF;
  INSERT INTO public."AuditLog" (id, "userId", action, details, reason)
  VALUES (gen_random_uuid()::text, p_actor, 'BULK_PRICE_UPDATE',
          format('Adjusted %s products by %s%% (%s)', affected, p_percent, p_tier),
          jsonb_build_object('percent', p_percent, 'tier', p_tier, 'count', affected)::text);
  RETURN jsonb_build_object('count', affected);
END;
$$;

REVOKE ALL ON FUNCTION public.receive_direct_stock(text, uuid, text, integer, text),
  public.bulk_product_prices(text, numeric, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.receive_direct_stock(text, uuid, text, integer, text),
  public.bulk_product_prices(text, numeric, text, text) TO service_role;

-- Match before limiting, even when the stored number uses a different script
-- or punctuation. Return the original customer fields unchanged.
CREATE FUNCTION public.search_customer_records(p_search text, p_phone text)
RETURNS TABLE(id text, name text, phone text, address text, balance numeric, group_name text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = pg_catalog AS $$
  WITH normalized AS (
    SELECT c.*, regexp_replace(translate(c.phone, '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'),
             '[^0-9]', '', 'g') AS digits
    FROM public."Customer" c
  ), searchable AS (
    SELECT c.*, CASE
      WHEN digits ~ '^(0020|20)0?1[0-9]' OR digits ~ '^0020[0-9]' OR btrim(c.phone) LIKE '+20%'
        THEN regexp_replace(digits, '^(0020|20)0?(?=[0-9])', '0')
      WHEN digits ~ '^1[0125][0-9]{8}$' THEN '0' || digits
      ELSE digits END AS local_phone
    FROM normalized c
  )
  SELECT c.id, c.name, c.phone, c.address, c.balance, g.name
  FROM searchable c LEFT JOIN public."CustomerGroup" g ON g.id = c."groupId"
  WHERE length(p_search) >= 2 AND (
    strpos(lower(regexp_replace(translate(c.name, '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'), '[[:space:]]+', ' ', 'g')), p_search) > 0
    OR (p_phone <> '' AND strpos(c.local_phone, p_phone) > 0)
  )
  ORDER BY (c.local_phone = p_phone) DESC NULLS LAST, c.name, c.id
  LIMIT 10;
$$;

REVOKE ALL ON FUNCTION public.search_customer_records(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_customer_records(text, text) TO service_role;

COMMIT;
