BEGIN;
SET LOCAL plpgsql.check_asserts = on;
DO $$
DECLARE
  sale jsonb := '{"method":"CREDIT","customerId":"c","amountPaid":0,"items":[{"productId":"item","quantity":1,"unitPrice":100}]}';
  pay jsonb := '{"customerId":"c","previousBalance":100,"amount":20,"method":"CASH"}';
  result jsonb;
  invoice_id text;
  anchor timestamp := timestamp '2099-01-01';
BEGIN
  INSERT INTO "User"(id,username,password,role,"updatedAt") VALUES ('root','test-root','fixture','ROOT',now());
  INSERT INTO "Category"(id,name) VALUES ('cat','Test');
  INSERT INTO "Product"(id,name,sku,"categoryId","costPrice","baseSellingPrice") VALUES ('item','Fixture','FIXTURE','cat',40,100);
  INSERT INTO "Location"(id,name,type) VALUES ('wh','Warehouse','WAREHOUSE');
  INSERT INTO "Inventory"(id,"productId","locationId",quantity) VALUES ('stock','item','wh',10);
  INSERT INTO "Customer"(id,name,"updatedAt") VALUES ('c','Buyer',now()), ('other','Other',now());
  result := public.create_sale_order('root',sale || jsonb_build_object('requestId',gen_random_uuid()));
  ASSERT result ? 'id',result::text;
  invoice_id := result->>'id';
  result := public.manage_order_draft('root','sale',invoice_id,'begin',NULL);
  ASSERT NOT (result ? 'error'),result::text;
  ASSERT NOT EXISTS (SELECT FROM "Invoice" WHERE "customerId"='c');
  BEGIN
    DELETE FROM "Customer" WHERE id='c';
    RAISE EXCEPTION 'Open draft did not prevent deletion';
  EXCEPTION WHEN foreign_key_violation THEN
    ASSERT SQLERRM='active_invoice_draft';
  END;
  DELETE FROM "Customer" WHERE id='other';
  ASSERT FOUND;
  PERFORM public.manage_order_draft('root','sale',invoice_id,'discard',NULL);
  DELETE FROM "Customer" WHERE id='c';
  ASSERT FOUND;
  INSERT INTO "Customer"(id,name,"updatedAt") VALUES ('c','Buyer',now());
  result := public.create_sale_order('root',sale || jsonb_build_object('requestId',gen_random_uuid()));
  ASSERT result ? 'id',result::text;
  -- Force a clock behind the last invoice, even on a slow test machine.
  UPDATE "Invoice" SET date=anchor WHERE id=result->>'id';
  result := public.post_customer_payment('root',pay || jsonb_build_object('requestId',gen_random_uuid()));
  ASSERT result ? 'amountPaid',result::text;
  ASSERT (SELECT max(timestamp) FROM "AuditLog" WHERE action='CUSTOMER_PAYMENT')=anchor+interval '1 millisecond';
  result := public.create_sale_order('root',sale || jsonb_build_object('requestId',gen_random_uuid()));
  ASSERT (SELECT date FROM "Invoice" WHERE id=result->>'id')=anchor+interval '2 milliseconds';
  ASSERT (SELECT balance FROM "Customer" WHERE id='c')=180;
END $$;
ROLLBACK;
