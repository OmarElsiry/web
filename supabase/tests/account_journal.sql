BEGIN;
DO $$
DECLARE
 p jsonb := '{"value":200,"expected":2000,"note":"agreement","origin":"web","requestId":"00000000-0000-4000-8000-000000000015"}';
 pay jsonb := '{"customerId":"c","previousBalance":200,"amount":120,"method":"CASH","requestId":"00000000-0000-4000-8000-000000000014"}';
 sale jsonb := '{"method":"CREDIT","customerId":"c","amountPaid":0,"items":[{"productId":"item","quantity":2,"unitPrice":250}],"requestId":"00000000-0000-4000-8000-000000000017"}';
 a jsonb; b jsonb; id text;
BEGIN
 INSERT INTO "User"(id,username,password,role,"updatedAt") VALUES
    ('root','test-root','fixture','ROOT',now()), ('view','test-view','fixture','READ_ONLY',now());
 INSERT INTO "Category"(id,name) VALUES ('cat','Test');
 INSERT INTO "Product"(id,name,sku,"categoryId","costPrice","baseSellingPrice") VALUES ('item','Fixture','FIXTURE','cat',40,100);
 INSERT INTO "Location"(id,name,type) VALUES ('wh','Warehouse','WAREHOUSE');
 INSERT INTO "Inventory"(id,"productId","locationId",quantity) VALUES ('stock','item','wh',10);
 INSERT INTO "Customer"(id,name,balance,"updatedAt") VALUES ('c','Buyer',2000,now());
 INSERT INTO "Supplier"(id,name,balance,"updatedAt") VALUES ('s','Supplier',2000,now());
 ASSERT NOT has_function_privilege('authenticated','public.zone_operations(text,text,text,jsonb)','EXECUTE');
 ASSERT public.zone_operations('view','customer','c',p)->>'error'='forbidden';
 a:=public.zone_operations('root','customer','c',p);
 ASSERT a ? 'saved',a::text;
 id:=a->>'saved';
 ASSERT public.zone_operations('root','customer','c',p)=a;
 ASSERT public.zone_operations('root','customer','c',p||'{"value":500}')->>'error'='request_conflict';
 ASSERT public.zone_operations('root','customer','c',p||jsonb_build_object('requestId',gen_random_uuid()))->>'error'='balance_changed';
 a:=public.post_customer_payment('root',pay);
 ASSERT a->>'amountPaid'='120.00',a::text;
 ASSERT public.post_customer_payment('root',pay)=a;
 b:=public.create_sale_order('root',sale);
 ASSERT b ? 'id',b::text;
 ASSERT public.create_sale_order('root',sale)=b;
 ASSERT public.create_sale_order('root',sale||'{"amountPaid":1}')->>'error'='request_conflict';
 ASSERT (SELECT quantity FROM "Inventory" WHERE "Inventory".id='stock')=8;
 a:=public.zone_operations('root','customer','c',p||jsonb_build_object('value',2380,'expected',580,'undo',id,'requestId',gen_random_uuid()));
 ASSERT a ? 'saved',a::text;
 ASSERT public.zone_operations('root','customer','c',p||jsonb_build_object('value',4180,'expected',2380,'undo',id,'requestId',gen_random_uuid()))->>'error'='cannot_undo';
 a:=public.zone_operations('root','customer','c','{}');
 ASSERT (a->>'balance')::numeric=2380 AND jsonb_array_length(a->'rows')=4,a::text;
 ASSERT (a#>>'{rows,0,before}')::numeric=2000 AND (a#>>'{rows,3,after}')::numeric=2380,a::text;
 a:=public.zone_operations('root','supplier','s',p||jsonb_build_object('value',0,'requestId',gen_random_uuid()));
 ASSERT a ? 'saved',a::text;
 ASSERT public.zone_operations('root','supplier','s','{}') @> '{"balance":0}';
 ASSERT NOT EXISTS(SELECT FROM zone_internal.changes WHERE after_row ? 'password');
 ASSERT jsonb_array_length(public.zone_operations('root','journal','','{}')->'changes')>0;
END $$;
ROLLBACK;
