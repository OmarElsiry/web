BEGIN;
DO $$
DECLARE
  first_request uuid := gen_random_uuid();
  adjustment jsonb;
  archive_result jsonb;
  result jsonb;
BEGIN
  INSERT INTO public."User"(id,username,password,role,"updatedAt") VALUES ('count-root','count-root','fixture','ROOT',now());
  INSERT INTO public."Location"(id,name,type) VALUES ('count-store','Warehouse','WAREHOUSE');
  INSERT INTO public."Category"(id,name) VALUES ('count-cat','Fixtures');
  INSERT INTO public."Product"(id,name,sku,"categoryId","costPrice","baseSellingPrice")
  VALUES ('count-first','Counted stock','COUNT-1','count-cat',10,50), ('count-second','Archive stock','COUNT-2','count-cat',10,50);
  INSERT INTO public."Inventory"(id,"productId","locationId",quantity)
  VALUES ('count-first-inventory','count-first','count-store',10),('count-second-inventory','count-second','count-store',0);

  adjustment := '[{"productId":"count-first","inventoryId":"count-first-inventory","revision":0,"currentStock":10,"actualStock":8}]';
  result := public.create_sale_order('count-root','{"method":"CASH","items":[{"productId":"count-first","quantity":9,"unitPrice":50}]}');
  ASSERT result->>'id' IS NOT NULL, result::text;
  result := public.reconcile_stocktake('count-root',gen_random_uuid(),'count-store',adjustment);
  ASSERT result->>'error'='stale_stocktake', result::text;
  ASSERT (SELECT quantity FROM public."Inventory" WHERE id='count-first-inventory')=1;
  UPDATE public."Inventory" SET quantity=10 WHERE id='count-first-inventory';
  result := public.reconcile_stocktake('count-root',gen_random_uuid(),'count-store',adjustment);
  ASSERT result->>'error'='stale_stocktake', result::text;

  adjustment := jsonb_set(adjustment,'{0,revision}',to_jsonb(2));
  result := public.reconcile_stocktake('count-root',first_request,'count-store',adjustment);
  ASSERT result->>'id'=first_request::text, result::text;
  result := public.reconcile_stocktake('count-root',first_request,'count-store',adjustment);
  ASSERT result->>'id'=first_request::text, result::text;
  ASSERT (SELECT count(*) FROM public."AuditLog" WHERE action='STOCKTAKE')=1;
  ASSERT (SELECT revision FROM public."Inventory" WHERE id='count-first-inventory')=3;
  ASSERT (SELECT quantity FROM public."Inventory" WHERE id='count-first-inventory')=8;

  archive_result := public.set_product_archive('count-root','count-first',true);
  ASSERT archive_result->>'error'='product_has_stock', archive_result::text;
  archive_result := public.set_product_archive('count-root','count-second',true);
  ASSERT archive_result->>'id'='count-second', archive_result::text;
  BEGIN
    DELETE FROM public."Product" WHERE id='count-second';
    RAISE EXCEPTION 'Product hard deletion was allowed';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  result := public.reconcile_stocktake('count-root',gen_random_uuid(),'count-store',
    '[{"productId":"count-first","inventoryId":"count-first-inventory","revision":3,"currentStock":8,"actualStock":7},
      {"productId":"count-second","inventoryId":"count-second-inventory","revision":0,"currentStock":0,"actualStock":1}]');
  ASSERT result->>'error'='stale_stocktake', result::text;
  ASSERT (SELECT quantity FROM public."Inventory" WHERE id='count-first-inventory')=8;
  archive_result := public.set_product_archive('count-root','count-second',false);
  ASSERT archive_result->>'id'='count-second', archive_result::text;
  ASSERT (SELECT "archivedAt" FROM public."Product" WHERE id='count-second') IS NULL;
END;
$$;
ROLLBACK;
