BEGIN;

SET LOCAL lock_timeout = '5s';

ALTER TABLE public."Product" ADD COLUMN IF NOT EXISTS "archivedAt" timestamp(3);
ALTER TABLE public."Inventory" ADD COLUMN IF NOT EXISTS revision integer NOT NULL DEFAULT 0;

CREATE FUNCTION public.bump_inventory_revision()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF NEW.quantity IS DISTINCT FROM OLD.quantity THEN
    NEW.revision := OLD.revision + 1;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER inventory_revision_on_quantity
BEFORE UPDATE OF quantity ON public."Inventory"
FOR EACH ROW EXECUTE FUNCTION public.bump_inventory_revision();

-- Older deployments may still try to delete inventory and history before deleting a product.
-- Rejecting the whole DELETE transaction keeps those child rows intact. Business reset uses TRUNCATE.
CREATE FUNCTION public.prevent_catalog_product_delete()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  RAISE EXCEPTION 'Archive products to preserve their history' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER product_requires_archive
BEFORE DELETE ON public."Product"
FOR EACH ROW EXECUTE FUNCTION public.prevent_catalog_product_delete();

CREATE FUNCTION public.check_active_product_for_stock_movement()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public."Transaction" AS movement
    WHERE movement.id = NEW."transactionId"
      AND movement.type IN ('SALE', 'IN')
  ) THEN
    PERFORM 1 FROM public."Product" WHERE id = NEW."productId" AND "archivedAt" IS NULL FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'product_archived'; END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER transaction_item_requires_active_product
BEFORE INSERT ON public."TransactionItem"
FOR EACH ROW EXECUTE FUNCTION public.check_active_product_for_stock_movement();

CREATE FUNCTION public.set_product_archive(p_actor text, p_product text, p_archive boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  product public."Product"%ROWTYPE;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public."User" AS actor
    WHERE actor.id = p_actor AND actor.role <> 'READ_ONLY' AND (
      actor.role = 'ROOT' OR 'products' = ANY(actor.permissions)
      OR (actor.role = 'ADMIN' AND COALESCE(cardinality(actor.permissions), 0) = 0)
    )
  ) THEN RETURN jsonb_build_object('error', 'forbidden'); END IF;
  IF p_archive IS NULL THEN RETURN jsonb_build_object('error', 'invalid_product'); END IF;

  SELECT * INTO product FROM public."Product" WHERE id = p_product FOR NO KEY UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'product_not_found'); END IF;
  IF (product."archivedAt" IS NOT NULL) = p_archive THEN RETURN jsonb_build_object('id', p_product); END IF;

  IF p_archive AND EXISTS (
    SELECT 1 FROM public."Inventory" WHERE "productId" = p_product AND quantity <> 0
  ) THEN RETURN jsonb_build_object('error', 'product_has_stock'); END IF;

  UPDATE public."Product"
  SET "archivedAt" = CASE WHEN p_archive THEN clock_timestamp() AT TIME ZONE 'UTC' ELSE NULL END
  WHERE id = p_product;

  INSERT INTO public."AuditLog" (id, "userId", action, details, reason)
  VALUES (gen_random_uuid()::text, p_actor, CASE WHEN p_archive THEN 'ARCHIVE_PRODUCT' ELSE 'RESTORE_PRODUCT' END,
    product.name, jsonb_build_object('productId', p_product, 'sku', product.sku)::text);
  RETURN jsonb_build_object('id', p_product);
END;
$$;

CREATE FUNCTION public.reconcile_stocktake(
  p_actor text, p_request uuid, p_warehouse text, p_adjustments jsonb
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  batch_id text := 'stocktake:' || p_request::text;
  changes jsonb := jsonb_build_object('warehouseId', p_warehouse, 'changes', p_adjustments);
  previous_batch public."AuditLog"%ROWTYPE;
  warehouse_id text;
  movement_id text;
  current_item public."Inventory"%ROWTYPE;
  adjustment record;
  difference bigint;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public."User" AS actor
    WHERE actor.id = p_actor AND actor.role <> 'READ_ONLY' AND (
      actor.role = 'ROOT' OR 'stocktake' = ANY(actor.permissions)
      OR (actor.role = 'ADMIN' AND COALESCE(cardinality(actor.permissions), 0) = 0)
    )
  ) THEN RETURN jsonb_build_object('error', 'forbidden'); END IF;

  IF p_request IS NULL OR jsonb_typeof(p_adjustments) IS DISTINCT FROM 'array'
  THEN RETURN jsonb_build_object('error', 'invalid_stocktake'); END IF;
  IF jsonb_array_length(p_adjustments) NOT BETWEEN 1 AND 5000
  THEN RETURN jsonb_build_object('error', 'invalid_stocktake'); END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(batch_id, 0));
  SELECT * INTO previous_batch FROM public."AuditLog" WHERE id = batch_id;
  IF FOUND THEN
    IF previous_batch.action = 'STOCKTAKE' AND previous_batch."userId" = p_actor
      AND previous_batch.reason::jsonb = changes
    THEN RETURN jsonb_build_object('id', p_request); END IF;
    RETURN jsonb_build_object('error', 'stocktake_request_conflict');
  END IF;

  SELECT id INTO warehouse_id FROM public."Location" WHERE type = 'WAREHOUSE' ORDER BY name, id LIMIT 1;
  IF warehouse_id IS NULL AND p_warehouse IS NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('supplier-receipt-main-warehouse', 0));
    SELECT id INTO warehouse_id FROM public."Location" WHERE type = 'WAREHOUSE' ORDER BY name, id LIMIT 1;
    IF warehouse_id IS NOT NULL THEN RETURN jsonb_build_object('error', 'stale_stocktake'); END IF;
    INSERT INTO public."Location"(id, name, type) VALUES (gen_random_uuid()::text, 'Main Warehouse', 'WAREHOUSE')
    RETURNING id INTO warehouse_id;
  ELSIF warehouse_id IS DISTINCT FROM p_warehouse THEN
    RETURN jsonb_build_object('error', 'stale_stocktake');
  END IF;

  IF (SELECT count(DISTINCT item->>'productId') FROM jsonb_array_elements(p_adjustments) AS lines(item))
    <> jsonb_array_length(p_adjustments)
  THEN RAISE EXCEPTION 'invalid_stocktake'; END IF;

  FOR adjustment IN
    SELECT * FROM jsonb_to_recordset(p_adjustments) AS line(
      "productId" text, "inventoryId" text, revision integer, "currentStock" integer, "actualStock" integer, reason text
    ) ORDER BY "productId"
  LOOP
    IF adjustment."actualStock" IS NULL OR adjustment."actualStock" < 0 OR adjustment."currentStock" IS NULL
      OR adjustment."actualStock" = adjustment."currentStock" OR length(adjustment.reason) > 500
      OR (adjustment."inventoryId" IS NULL) <> (adjustment.revision IS NULL)
    THEN RAISE EXCEPTION 'invalid_stocktake'; END IF;
    difference := adjustment."actualStock"::bigint - adjustment."currentStock"::bigint;
    IF abs(difference) > 2147483647 THEN RAISE EXCEPTION 'invalid_stocktake'; END IF;

    PERFORM 1 FROM public."Product" WHERE id = adjustment."productId" AND "archivedAt" IS NULL FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'stale_stocktake'; END IF;

    SELECT * INTO current_item FROM public."Inventory"
    WHERE "productId" = adjustment."productId" AND "locationId" = warehouse_id FOR UPDATE;
    IF current_item.id IS DISTINCT FROM adjustment."inventoryId"
      OR current_item.revision IS DISTINCT FROM adjustment.revision
      OR COALESCE(current_item.quantity, 0) <> adjustment."currentStock"
    THEN RAISE EXCEPTION 'stale_stocktake'; END IF;

    IF current_item.id IS NULL THEN
      INSERT INTO public."Inventory" (id, "productId", "locationId", quantity)
      VALUES (gen_random_uuid()::text, adjustment."productId", warehouse_id, adjustment."actualStock")
      ON CONFLICT ("productId", "locationId") DO NOTHING;
      IF NOT FOUND THEN RAISE EXCEPTION 'stale_stocktake'; END IF;
    ELSE
      UPDATE public."Inventory" SET quantity = adjustment."actualStock" WHERE id = current_item.id;
    END IF;

    movement_id := gen_random_uuid()::text;
    INSERT INTO public."Transaction" (id, type, notes, "fromLocationId", "toLocationId", "createdById")
    VALUES (movement_id, (CASE WHEN difference > 0 THEN 'IN' ELSE 'OUT' END)::public."TransactionType",
      'Stocktake: ' || COALESCE(NULLIF(btrim(adjustment.reason), ''), 'Manual Adjustment'),
      CASE WHEN difference < 0 THEN warehouse_id END, CASE WHEN difference > 0 THEN warehouse_id END, p_actor);
    INSERT INTO public."TransactionItem" (id, "transactionId", "productId", quantity)
    VALUES (gen_random_uuid()::text, movement_id, adjustment."productId", abs(difference)::integer);
  END LOOP;

  INSERT INTO public."AuditLog" (id, "userId", action, details, reason)
  VALUES (batch_id, p_actor, 'STOCKTAKE', format('%s warehouse adjustments', jsonb_array_length(p_adjustments)), changes::text);
  RETURN jsonb_build_object('id', p_request);
EXCEPTION
  WHEN raise_exception THEN RETURN jsonb_build_object('error', SQLERRM);
  WHEN invalid_text_representation OR numeric_value_out_of_range
    THEN RETURN jsonb_build_object('error', 'invalid_stocktake');
END;
$$;

REVOKE ALL ON FUNCTION public.set_product_archive(text, text, boolean),
  public.reconcile_stocktake(text, uuid, text, jsonb),
  public.bump_inventory_revision(), public.prevent_catalog_product_delete(),
  public.check_active_product_for_stock_movement()
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_product_archive(text, text, boolean),
  public.reconcile_stocktake(text, uuid, text, jsonb) TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
