BEGIN;
DO $$
DECLARE
 actor text;
 r jsonb;
BEGIN
 INSERT INTO "Category"(id,name) VALUES ('fav','Favorites');
 INSERT INTO "Product"(id,name,sku,"categoryId","costPrice","baseSellingPrice") VALUES ('fav','Favorite','STAR','fav',1,5);
 INSERT INTO "User"(id,username,password,role,"updatedAt") VALUES
 ('root','root','fixture','ROOT',now()),('admin','admin','fixture','ADMIN',now()),
 ('sales','sales','fixture','SALESPERSON',now()),('acct','acct','fixture','ACCOUNTANT',now()),
 ('view','view','fixture','READ_ONLY',now()),('scoped','scoped','fixture','ADMIN',now());
 UPDATE "User" SET permissions=ARRAY['invoices'] WHERE id='scoped';
 ASSERT NOT has_function_privilege('authenticated','public.sync_sale_favorites(text,jsonb,jsonb)','EXECUTE');
 FOREACH actor IN ARRAY ARRAY['root','admin','sales'] LOOP
   ASSERT public.sync_sale_favorites(actor,'{}','[]')='{"ids":[]}'::jsonb;
   r:=public.sync_sale_favorites(actor,'{}','["fav","missing"]');
   ASSERT r='{"ids":["fav"]}'::jsonb;
   ASSERT public.sync_sale_favorites(actor,'{"fav":true}','[]')=r;
   ASSERT public.sync_sale_favorites(actor,'{"fav":false}','[]')='{"ids":[]}'::jsonb;
   ASSERT public.sync_sale_favorites(actor,'{}','["fav"]')='{"ids":[]}'::jsonb;
 END LOOP;
 FOREACH actor IN ARRAY ARRAY['acct','scoped','view'] LOOP
   ASSERT public.sync_sale_favorites(actor,'{"fav":true}','[]')->>'error'='forbidden';
 END LOOP;
 UPDATE "User" SET permissions=ARRAY['sales'] WHERE id IN ('scoped','view');
 ASSERT public.sync_sale_favorites('scoped','{"fav":true}','[]')='{"ids":["fav"]}'::jsonb;
 ASSERT public.sync_sale_favorites('view','{"fav":true}','[]')->>'error'='forbidden';
 UPDATE "Product" SET "archivedAt"=now() WHERE id='fav';
 ASSERT public.sync_sale_favorites('scoped','{}','[]')='{"ids":[]}'::jsonb;
END $$;
ROLLBACK;
