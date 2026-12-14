BEGIN;
DO $test$
DECLARE
  order_input jsonb := '{"method":"CREDIT","customerId":"buyer","amountPaid":50,
    "items":[{"productId":"item","quantity":2,"unitPrice":100}]}';
  sale jsonb;
  items jsonb;
  quote jsonb;
  payload jsonb;
  confirmation jsonb;
BEGIN
  INSERT INTO "User"(id,username,password,role,"updatedAt") VALUES
    ('root','test-root','fixture','ROOT',now()), ('view','test-view','fixture','READ_ONLY',now());
  INSERT INTO "Category"(id,name) VALUES ('cat','Test');
  INSERT INTO "Product"(id,name,sku,"categoryId","costPrice","baseSellingPrice")
    VALUES ('item','Fixture','FIXTURE','cat',40,100);
  INSERT INTO "Location"(id,name,type) VALUES ('wh','Warehouse','WAREHOUSE');
  INSERT INTO "Inventory"(id,"productId","locationId",quantity) VALUES ('stock','item','wh',10);
  INSERT INTO "Customer"(id,name,balance,"updatedAt") VALUES ('buyer','Buyer',0,now());
  sale := public.create_sale_order('root', order_input);
  SELECT jsonb_build_array(jsonb_build_object('itemId',id,'productId','item','expectedAvailable',2,
    'quantity',2,'unitPrice',100,'condition','NEW')) INTO items FROM "InvoiceItem" WHERE "invoiceId"=sale->>'id';
  ASSERT NOT has_function_privilege('authenticated','public.preview_order_refund(text,text,jsonb)','EXECUTE');
  ASSERT NOT has_function_privilege('anon','public.preview_order_refund(text,text,jsonb)','EXECUTE');
  ASSERT public.preview_order_refund('view',sale->>'id',items)->>'error' = 'forbidden';
  ASSERT public.preview_order_refund('root',sale->>'id',items || items)->>'error' = 'refund_invoice_changed';
  quote := public.preview_order_refund('root',sale->>'id',items);
  ASSERT quote = '{"total":200,"balanceBefore":150,"balanceAfter":0,"debtApplied":150,"reimburse":50}'::jsonb, quote::text;
  ASSERT public.post_customer_payment('root',
    '{"customerId":"buyer","previousBalance":150,"amount":100,"method":"CASH"}') @> '{"remainingBalance":50}';
  PERFORM pg_sleep(0.003);
  ASSERT public.create_sale_order('root',order_input) @> '{"previousBalance":50,"currentBalance":200}';
  payload := jsonb_build_object('items',items,'expectedQuote',quote);
  ASSERT public.record_order_refund('root','r1',sale->>'id',payload)->>'error' = 'refund_quote_changed';
  ASSERT NOT EXISTS (SELECT FROM "Refund");
  ASSERT (SELECT quantity FROM "Inventory" WHERE id='stock') = 6;
  ASSERT (SELECT balance FROM "Customer" WHERE id='buyer') = 200;

  quote := public.preview_order_refund('root',sale->>'id',items);
  ASSERT quote = '{"total":200,"balanceBefore":200,"balanceAfter":150,"debtApplied":50,"reimburse":150}'::jsonb, quote::text;
  ASSERT public.invoice_settlements('view',jsonb_build_array(sale->>'id'))->(sale->>'id')
    @> '{"invoiceDue":50,"liveBalance":200,"refundedAmount":0}';
  payload := jsonb_build_object('items',items,'expectedQuote',quote);
  confirmation := public.record_order_refund('root','r1',sale->>'id',payload);
  ASSERT confirmation @> '{"debtApplied":50,"reimburse":150}', confirmation::text;
  ASSERT public.record_order_refund('root','r1',sale->>'id',payload) = confirmation;
  ASSERT (SELECT balance FROM "Customer" WHERE id='buyer') = 150;
  ASSERT (SELECT quantity FROM "Inventory" WHERE id='stock') = 8;
END;
$test$;
ROLLBACK;
