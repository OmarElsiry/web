BEGIN;

DO $$
DECLARE
  receipt jsonb;
  invoice jsonb;
BEGIN
  INSERT INTO public."User" (id, username, password, role, "updatedAt")
  VALUES ('warehouse-test-user', 'warehouse-test-user', 'fixture', 'ROOT', now());
  INSERT INTO public."Category" (id, name)
  VALUES ('warehouse-test-category', 'Warehouse test category');
  INSERT INTO public."Location" (id, name, type)
  VALUES ('warehouse-test-vehicle', 'A vehicle', 'VEHICLE'),
         ('warehouse-test-store', 'Warehouse', 'WAREHOUSE');
  INSERT INTO public."Product" (id, name, sku, "categoryId", "costPrice", "baseSellingPrice")
  VALUES ('warehouse-test-product', 'Warehouse test item', 'WAREHOUSE-TEST', 'warehouse-test-category', 30, 50);

  receipt := public.record_supplier_stock_receipt('warehouse-test-user', 'warehouse-test-receipt', 'SUPPLIER_SUPPLY', '{
    "newSupplierName": "Warehouse test supplier", "amount": 90, "settlementMode": "UNPAID",
    "stock": {"locationId": null, "items": [{"productId": "warehouse-test-product", "quantity": 3}]}
  }');
  IF receipt->>'transactionId' IS NULL OR (SELECT "toLocationId" FROM public."Transaction"
    WHERE id = receipt->>'transactionId') IS DISTINCT FROM 'warehouse-test-store' THEN
    RAISE EXCEPTION 'Expected the receipt to use the warehouse: %', receipt;
  END IF;

  invoice := public.create_sale_order('warehouse-test-user', '{
    "method": "CASH", "amountPaid": 50,
    "items": [{"productId": "warehouse-test-product", "quantity": 1, "unitPrice": 50}]
  }');
  IF invoice->>'id' IS NULL OR (SELECT quantity FROM public."Inventory"
    WHERE "productId" = 'warehouse-test-product' AND "locationId" = 'warehouse-test-store') IS DISTINCT FROM 2
    OR EXISTS (SELECT 1 FROM public."Inventory" WHERE "locationId" = 'warehouse-test-vehicle') THEN
    RAISE EXCEPTION 'Expected the sale to deduct from the warehouse: %', invoice;
  END IF;
END;
$$;

ROLLBACK;
