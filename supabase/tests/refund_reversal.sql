-- Execute on the disposable fixture after 028. Each failure must leave the
-- return, debtor, balances and inventory exactly as posted.
BEGIN;
DO $test$
DECLARE
  invoice jsonb;
  items jsonb;
  answer jsonb;
  review jsonb := '{"reason":"Wrong condition","total":200,"debtApplied":75,"payoutReviewed":true,"origin":"web"}';
  direct jsonb := '{"items":[{"productId":"test-item","quantity":1,"condition":"NEW","unitPrice":100}]}';
BEGIN
  INSERT INTO "User"(id,username,password,role,permissions,"updatedAt") VALUES
    ('root','test-root','fixture','ROOT','{}',now()),('admin','test-admin','fixture','ADMIN','{invoices}',now()),
    ('scoped','test-scoped','fixture','ADMIN','{dashboard}',now()),('viewer','test-view','fixture','READ_ONLY','{invoices}',now());
  INSERT INTO "Category"(id,name) VALUES ('cat','Reversal');
  INSERT INTO "Product"(id,name,sku,"categoryId","costPrice","baseSellingPrice")
    VALUES ('test-item','Fixture','REV-1','cat',40,100), ('other','Other','REV-2','cat',40,100);
  INSERT INTO "Location"(id,name,type) VALUES ('wh','Warehouse','WAREHOUSE');
  INSERT INTO "Inventory"(id,"productId","locationId",quantity) VALUES ('stock','test-item','wh',10), ('stock2','other','wh',10);
  INSERT INTO "Customer"(id,name,balance,"updatedAt") VALUES ('buyer','Buyer',35,now());

  invoice := public.create_sale_order('root','{"method":"CASH","customerId":"buyer","amountPaid":125,
    "items":[{"productId":"test-item","quantity":2,"unitPrice":100}]}');
  ASSERT invoice @> '{"currentBalance":110}',invoice::text;
  SELECT jsonb_build_object('items',jsonb_build_array(
    jsonb_build_object('itemId',id,'productId','test-item','quantity',1,'unitPrice',100,'condition','NEW'),
    jsonb_build_object('itemId',id,'productId','test-item','quantity',1,'unitPrice',100,'condition','DEFECTIVE')))
    INTO items FROM "InvoiceItem" WHERE "invoiceId"=invoice->>'id';
  answer := public.record_order_refund('root','rev1',invoice->>'id',items);
  ASSERT answer @> '{"debtApplied":75,"reimburse":125}',answer::text;
  ASSERT NOT has_function_privilege('authenticated','public.reverse_order_refund(text,text,jsonb)','EXECUTE');
  ASSERT public.reverse_order_refund('viewer','rev1',review)->>'error'='forbidden';
  ASSERT public.reverse_order_refund('scoped','rev1',review)->>'error'='forbidden';
  ASSERT public.reverse_order_refund('admin','rev1',review-'reason')->>'error'='review_required';
  ASSERT public.reverse_order_refund('admin','rev1',review || '{"payoutReviewed":false}')->>'error'='review_required';
  ASSERT public.reverse_order_refund('admin','rev1',review || '{"total":201}')->>'error'='history_changed';
  ASSERT (SELECT balance FROM "Customer" WHERE id='buyer')=35;
  ASSERT (SELECT quantity FROM "Inventory" WHERE id='stock')=9;
  ASSERT (SELECT "defectiveStock" FROM "Product" WHERE id='test-item')=1;

  answer := public.reverse_order_refund('admin','rev1',review);
  ASSERT answer @> '{"restoredDebt":75,"payout":125}',answer::text;
  ASSERT public.reverse_order_refund('admin','rev1',review)=answer;
  ASSERT public.reverse_order_refund('root','rev1',review)->>'error'='refund_reversed';
  ASSERT public.record_order_refund('root','rev1',invoice->>'id',items)->>'error'='refund_reversed';
  ASSERT (SELECT balance FROM "Customer" WHERE id='buyer')=110;
  ASSERT (SELECT quantity FROM "Inventory" WHERE id='stock')=8;
  ASSERT (SELECT "defectiveStock"=0 AND "totalRefunded"=0 FROM "Product" WHERE id='test-item');
  ASSERT (SELECT available FROM public.invoice_refund_availability(invoice->>'id'))=2;
  ASSERT (SELECT jsonb_array_length(reason::jsonb->'items')=2 AND reason::jsonb->>'reason'='Wrong condition'
    FROM "AuditLog" WHERE id='refund-reversal:rev1');
  ASSERT (SELECT count(*) FROM "TransactionItem" WHERE "transactionId"='refund-reversal:rev1')=1;

  -- A replacement uses a fresh id and the original invoice's released capacity.
  items := jsonb_set(items,'{items}',jsonb_build_array(items#>'{items,0}'));
  ASSERT public.record_order_refund('root','rev2',invoice->>'id',items) @> '{"debtApplied":75,"reimburse":25}';
  ASSERT public.record_order_refund('root','rev3',invoice->>'id',items) @> '{"debtApplied":0,"reimburse":100}';
  review := review || '{"total":100}';
  ASSERT public.reverse_order_refund('root','rev2',review)->>'error'='history_changed';
  review := review || '{"debtApplied":0}';
  UPDATE "Inventory" SET quantity=quantity-1 WHERE id='stock';
  UPDATE "Inventory" SET quantity=quantity+1 WHERE id='stock';
  ASSERT public.reverse_order_refund('root','rev3',review)->>'error'='stock_changed';
  ASSERT (SELECT count(*) FROM "Refund" WHERE "invoiceId"=invoice->>'id')=2;

  ASSERT public.record_order_refund('root','direct',NULL,direct) @> '{"debtApplied":0,"reimburse":100}';
  ASSERT public.reverse_order_refund('root','direct',review) @> '{"restoredDebt":0,"payout":100}';
  ASSERT (SELECT quantity FROM "Inventory" WHERE id='stock')=10;
  ASSERT (SELECT balance FROM "Customer" WHERE id='buyer')=35;
  ASSERT public.reverse_order_refund('root','legacy',review)->>'error'='legacy_refund';
END $test$;
ROLLBACK;
