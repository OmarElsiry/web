BEGIN;

DO $$
DECLARE
  invoice jsonb;
BEGIN
  INSERT INTO public."User" (id, username, password, role, "updatedAt")
  VALUES ('no-warehouse-user', 'no-warehouse-user', 'fixture', 'ROOT', now());
  INSERT INTO public."Category" (id, name)
  VALUES ('no-warehouse-cat', 'Warehouse requirement');
  INSERT INTO public."Product" (id, name, sku, "categoryId", "costPrice", "baseSellingPrice")
  VALUES ('no-warehouse-product', 'Warehouse test item', 'NO-WAREHOUSE-TEST', 'no-warehouse-cat', 30, 50);
  INSERT INTO public."Location" (id, name, type) VALUES ('no-warehouse-vehicle', 'Vehicle', 'VEHICLE');
  INSERT INTO public."Inventory" (id, "productId", "locationId", quantity)
  VALUES ('no-warehouse-stock', 'no-warehouse-product', 'no-warehouse-vehicle', 10);

  invoice := public.create_sale_order('no-warehouse-user', '{
    "method": "CASH", "amountPaid": 50,
    "items": [{"productId": "no-warehouse-product", "quantity": 1, "unitPrice": 50}]
  }');
  IF invoice->>'error' IS DISTINCT FROM 'insufficient_stock'
    OR (SELECT quantity FROM public."Inventory" WHERE id = 'no-warehouse-stock') IS DISTINCT FROM 10 THEN
    RAISE EXCEPTION 'Expected vehicle stock to stay untouched when the warehouse is absent: %', invoice;
  END IF;
END;
$$;

ROLLBACK;
