BEGIN;

DO $test$
DECLARE
  lines jsonb := '[{"productId":"walk-in-p","quantity":1,"unitPrice":1000}]';
  unpaid jsonb;
  walk_in jsonb;
  customer_sale jsonb;
  quote jsonb;
  line_id text;
BEGIN
  INSERT INTO "User"(id,username,password,role,"updatedAt")
  VALUES ('walk-in-actor','walk-in-actor','fixture','ROOT',now());
  INSERT INTO "Category"(id,name) VALUES ('walk-in-c','Fixture');
  INSERT INTO "Product"(id,name,sku,"categoryId","costPrice","baseSellingPrice")
  VALUES ('walk-in-p','Item','FIXTURE-WALK-IN','walk-in-c',400,1000);
  INSERT INTO "Location"(id,name,type) VALUES ('walk-in-w','Warehouse One','WAREHOUSE');
  INSERT INTO "Inventory"(id,"productId","locationId",quantity)
  VALUES ('walk-in-stock','walk-in-p','walk-in-w',10);

  unpaid := jsonb_build_object('method','CREDIT','amountPaid',0,'items',lines);
  ASSERT public.create_sale_order('walk-in-actor',unpaid)->>'error' = 'walk_in_requires_full_payment';
  ASSERT public.create_sale_order('walk-in-actor',unpaid || '{"amountPaid":1000}') ->>'error' = 'walk_in_requires_full_payment';
  ASSERT public.create_sale_order('walk-in-actor',unpaid || '{"method":"CASH","amountPaid":999.99}') ->>'error' = 'walk_in_requires_full_payment';
  ASSERT public.create_sale_order('walk-in-actor',unpaid || '{"method":"INSTAPAY","amountPaid":1000.01}') ->>'error' = 'walk_in_requires_full_payment';
  ASSERT (SELECT quantity FROM "Inventory" WHERE id='walk-in-stock') = 10;
  ASSERT NOT EXISTS (SELECT 1 FROM "Invoice" WHERE "userId"='walk-in-actor');
  ASSERT NOT EXISTS (SELECT 1 FROM "Transaction" WHERE "createdById"='walk-in-actor');

  walk_in := public.create_sale_order('walk-in-actor',unpaid || '{"method":"CASH","amountPaid":1000}');
  ASSERT walk_in->>'id' IS NOT NULL, walk_in::text;
  ASSERT (walk_in->>'currentBalance')::numeric = 0 AND walk_in->>'customerId' IS NULL;
  ASSERT (SELECT quantity FROM "Inventory" WHERE id='walk-in-stock') = 9;

  quote := public.correct_sale_invoice('walk-in-actor',walk_in->>'id',NULL);
  SELECT id INTO line_id FROM "InvoiceItem" WHERE "invoiceId"=walk_in->>'id';
  ASSERT public.correct_sale_invoice('walk-in-actor',walk_in->>'id',jsonb_build_object(
    'version',quote->>'version','name','','phone','',
    'prices',jsonb_build_array(jsonb_build_object('itemId',line_id,'unitPrice',1001))
  ))->>'error' = 'walk_in_requires_full_payment';
  ASSERT (SELECT "totalAmount" FROM "Invoice" WHERE id=walk_in->>'id') = 1000;

  customer_sale := public.create_sale_order('walk-in-actor',unpaid || '{"name":"Named buyer"}');
  ASSERT customer_sale->>'customerId' IS NOT NULL AND (customer_sale->>'currentBalance')::numeric = 1000;
  ASSERT (SELECT balance FROM "Customer" WHERE id=customer_sale->>'customerId') = 1000;
  ASSERT (SELECT quantity FROM "Inventory" WHERE id='walk-in-stock') = 8;
END;
$test$;

ROLLBACK;
