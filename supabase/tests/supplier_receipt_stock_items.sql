BEGIN;

DO $$
DECLARE
  actor_id text := gen_random_uuid()::text;
  stock_only_actor text := gen_random_uuid()::text;
  first_request text := gen_random_uuid()::text;
  first_payload jsonb;
  receipt jsonb;
  result jsonb;
  supplier_id text;
BEGIN
  INSERT INTO public."User" (id, username, password, role, permissions, "updatedAt")
  VALUES
    (actor_id, actor_id, 'fixture', 'ADMIN', ARRAY[]::text[], now()),
    (stock_only_actor, stock_only_actor, 'fixture', 'ADMIN', ARRAY['movements'], now());

  first_payload := '{
    "newSupplierName": "Receipt test supplier",
    "amount": 450,
    "paid": 150,
    "settlementMode": "PARTIAL",
    "stock": {"locationId": null, "items": [
      {"quantity": 6, "newProduct": {"name": "First", "sku": "RECEIPT-TEST-A", "newCategoryName": "Receipt test category", "costPrice": 30, "baseSellingPrice": 50}},
      {"quantity": 3, "newProduct": {"name": "Second", "sku": "RECEIPT-TEST-B", "newCategoryName": "Receipt test category", "costPrice": 90, "baseSellingPrice": 120}}
    ]}
  }';

  receipt := public.record_supplier_stock_receipt(actor_id, first_request, 'SUPPLIER_SUPPLY', first_payload);
  supplier_id := receipt->>'supplierId';
  IF receipt->>'transactionId' IS NULL OR (receipt->>'newBalance')::numeric IS DISTINCT FROM 300 THEN
    RAISE EXCEPTION 'Expected a complete stock receipt, got %', receipt;
  END IF;

  result := public.record_supplier_stock_receipt(actor_id, first_request, 'SUPPLIER_SUPPLY', first_payload);
  IF result IS DISTINCT FROM receipt THEN
    RAISE EXCEPTION 'Retry must return the original receipt';
  END IF;

  IF (SELECT count(*) FROM public."Category" WHERE name = 'Receipt test category') <> 1
    OR (SELECT count(*) FROM public."Transaction" AS tx WHERE tx."supplierId" = supplier_id AND tx.type = 'IN') <> 1
    OR (SELECT count(*) FROM public."TransactionItem" AS line WHERE line."transactionId" = receipt->>'transactionId') <> 2
    OR (SELECT quantity FROM public."Inventory" JOIN public."Product" ON "Product".id = "Inventory"."productId" WHERE sku = 'RECEIPT-TEST-A') IS DISTINCT FROM 6
    OR (SELECT quantity FROM public."Inventory" JOIN public."Product" ON "Product".id = "Inventory"."productId" WHERE sku = 'RECEIPT-TEST-B') IS DISTINCT FROM 3
    OR (SELECT balance FROM public."Supplier" AS supplier WHERE supplier.id = supplier_id) IS DISTINCT FROM 300
  THEN
    RAISE EXCEPTION 'Expected each stock line and supplier balance to be posted exactly once';
  END IF;

  result := public.record_supplier_stock_receipt(
    actor_id, gen_random_uuid()::text, 'SUPPLIER_SUPPLY',
    '{
      "newSupplierName": "Supplier that must roll back",
      "amount": 100,
      "settlementMode": "UNPAID",
      "stock": {"locationId": null, "items": [
        {"quantity": 2, "newProduct": {"name": "Temporary", "sku": "RECEIPT-TEST-0", "newCategoryName": "Category that must roll back", "costPrice": 10, "baseSellingPrice": 20}},
        {"quantity": 1, "newProduct": {"name": "Duplicate", "sku": "RECEIPT-TEST-A", "newCategoryName": "Category that must roll back", "costPrice": 10, "baseSellingPrice": 20}}
      ]}
    }'
  );
  IF result->>'error' IS DISTINCT FROM 'duplicate_sku'
    OR EXISTS (SELECT 1 FROM public."Supplier" WHERE name = 'Supplier that must roll back')
    OR EXISTS (SELECT 1 FROM public."Category" WHERE name = 'Category that must roll back')
    OR EXISTS (SELECT 1 FROM public."Product" WHERE sku = 'RECEIPT-TEST-0')
  THEN
    RAISE EXCEPTION 'A duplicate SKU must roll back the entire receipt, got %', result;
  END IF;

  result := public.record_supplier_stock_receipt(stock_only_actor, gen_random_uuid()::text, 'SUPPLIER_SUPPLY', first_payload);
  IF result->>'error' IS DISTINCT FROM 'catalog_forbidden' THEN
    RAISE EXCEPTION 'Creating products requires catalog permission, got %', result;
  END IF;
END;
$$;

ROLLBACK;
