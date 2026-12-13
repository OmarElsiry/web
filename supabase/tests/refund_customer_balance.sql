BEGIN;

DO $test$
DECLARE
  sale jsonb := '{"method":"CREDIT","customerId":"buyer","amountPaid":0,
    "items":[{"productId":"item","quantity":2,"unitPrice":100}]}';
  invoice jsonb;
  payload jsonb;
  result jsonb;
  correction jsonb := '{"balanceCorrection":{"expected":35,"value":12.34}}';
BEGIN
  INSERT INTO "User"(id,username,password,role,"updatedAt") VALUES
    ('root','test-root','fixture','ROOT',now()), ('view','test-view','fixture','READ_ONLY',now());
  INSERT INTO "Category"(id,name) VALUES ('cat','Test');
  INSERT INTO "Product"(id,name,sku,"categoryId","costPrice","baseSellingPrice")
    VALUES ('item','Fixture','FIXTURE','cat',40,100);
  INSERT INTO "Location"(id,name,type) VALUES ('wh','Warehouse','WAREHOUSE');
  INSERT INTO "Inventory"(id,"productId","locationId",quantity) VALUES ('stock','item','wh',10);
  INSERT INTO "Customer"(id,name,balance,"updatedAt") VALUES ('buyer','Buyer',35,now()),('control','Other',90,now());

  invoice := public.create_sale_order('root', sale);
  ASSERT (invoice->>'currentBalance')::numeric = 235, invoice::text;
  SELECT jsonb_build_object('items',jsonb_build_array(jsonb_build_object(
    'itemId',id,'productId','item','expectedAvailable',2,'quantity',1,'unitPrice',100,'condition','NEW')))
    INTO payload FROM "InvoiceItem" WHERE "invoiceId"=invoice->>'id';
  ASSERT NOT has_function_privilege('authenticated','public.record_order_refund(text,text,text,jsonb)','EXECUTE');
  ASSERT public.record_order_refund('view','bad',invoice->>'id',payload)->>'error' = 'forbidden';
  ASSERT public.record_order_refund('root','bad',invoice->>'id',
    jsonb_set(payload,'{items,0,unitPrice}','110'))->>'error' = 'refund_invoice_changed';
  ASSERT public.record_order_refund('root','bad',invoice->>'id',
    jsonb_set(payload,'{items}',(payload->'items') || (payload->'items')))->>'error' = 'refund_invoice_changed';
  ASSERT NOT EXISTS (SELECT FROM "Refund");
  ASSERT (SELECT quantity FROM "Inventory" WHERE id='stock') = 8;
  result := public.record_order_refund('root','r1',invoice->>'id',payload);
  ASSERT result @> '{"debtApplied":100,"reimburse":0}', result::text;
  ASSERT public.record_order_refund('root','r1',invoice->>'id',payload) = result;
  ASSERT public.record_order_refund('root','stale',invoice->>'id',payload)->>'error' = 'refund_invoice_changed';
  ASSERT (SELECT balance FROM "Customer" WHERE id='buyer') = 135;
  ASSERT (SELECT quantity FROM "Inventory" WHERE id='stock') = 9;
  payload := jsonb_set(jsonb_set(payload,'{items,0,expectedAvailable}','1'),'{items,0,condition}','"DEFECTIVE"');
  ASSERT public.record_order_refund('root','r2',invoice->>'id',payload) @> '{"debtApplied":100,"reimburse":0}';
  ASSERT (SELECT balance FROM "Customer" WHERE id='buyer') = 35;
  ASSERT (SELECT "defectiveStock" FROM "Product" WHERE id='item') = 1;
  ASSERT (SELECT quantity FROM "Inventory" WHERE id='stock') = 9;
  ASSERT (SELECT "currentBalance" FROM "Invoice" WHERE id=invoice->>'id') = 235;
  ASSERT public.create_sale_order('root',sale || correction ||
    '{"items":[{"productId":"item","quantity":99,"unitPrice":100}]}')->>'error' = 'insufficient_stock';
  ASSERT (SELECT balance FROM "Customer" WHERE id='buyer') = 35;
  ASSERT NOT EXISTS (SELECT FROM "AuditLog" WHERE action='CUSTOMER_BALANCE_ADJUSTMENT');
  invoice := public.create_sale_order('root',sale || correction || '{"amountPaid":125}');
  ASSERT invoice @> '{"previousBalance":12.34,"currentBalance":87.34}', invoice::text;
  ASSERT public.create_sale_order('root',sale || correction)->>'error' = 'balance_changed';
  ASSERT (SELECT count(*) FROM "AuditLog" WHERE action='CUSTOMER_BALANCE_ADJUSTMENT') = 1;
  ASSERT (SELECT count(*) FROM "Invoice") = 2;
  SELECT jsonb_set(payload,'{items,0}', jsonb_build_object('itemId',id,'productId','item','quantity',2,
    'expectedAvailable',2,'unitPrice',100,'condition','NEW')) INTO payload FROM "InvoiceItem" WHERE "invoiceId"=invoice->>'id';
  ASSERT public.record_order_refund('root','r3',invoice->>'id',payload) @> '{"debtApplied":75,"reimburse":125}';
  ASSERT (SELECT balance FROM "Customer" WHERE id='buyer') = 12.34;

  invoice := public.create_sale_order('root',sale || '{"method":"CASH","amountPaid":200}');
  SELECT jsonb_set(payload,'{items,0,itemId}',to_jsonb(id)) INTO payload FROM "InvoiceItem" WHERE "invoiceId"=invoice->>'id';
  ASSERT public.record_order_refund('root','r4',invoice->>'id',payload) @> '{"debtApplied":0,"reimburse":200}';
  ASSERT public.record_order_refund('root','r5',NULL,payload) @> '{"debtApplied":0,"reimburse":200}';
  ASSERT (SELECT balance FROM "Customer" WHERE id='buyer') = 12.34;
  invoice := public.create_sale_order('root',sale);
  ASSERT invoice @> '{"previousBalance":12.34,"currentBalance":212.34}';
  ASSERT public.post_customer_payment('root',
    '{"customerId":"buyer","previousBalance":212.34,"amount":212.34,"method":"CASH"}') @> '{"remainingBalance":0}';
  PERFORM pg_sleep(0.003);
  ASSERT public.create_sale_order('root',sale) @> '{"previousBalance":0,"currentBalance":200}';
  SELECT jsonb_set(payload,'{items,0,itemId}',to_jsonb(id)) INTO payload FROM "InvoiceItem" WHERE "invoiceId"=invoice->>'id';
  ASSERT public.record_order_refund('root','r6',invoice->>'id',payload) @> '{"debtApplied":0,"reimburse":200}';
  ASSERT (SELECT balance FROM "Customer" WHERE id='buyer') = 200;
  ASSERT (SELECT balance FROM "Customer" WHERE id='control') = 90;
END;
$test$;

ROLLBACK;
