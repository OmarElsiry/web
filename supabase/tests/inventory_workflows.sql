BEGIN;
DO $$
DECLARE
  request_id uuid := gen_random_uuid();
  preview jsonb;
  result jsonb;
BEGIN
  INSERT INTO public."User"(id, username, password, role, "updatedAt")
    VALUES ('stock-root','stock-root','fixture','ROOT',now()), ('stock-reader','stock-reader','fixture','READ_ONLY',now());
  INSERT INTO public."Category"(id,name) VALUES ('stock-cat','Stock fixtures');
  INSERT INTO public."Product"(id,name,sku,"categoryId","costPrice","baseSellingPrice","retailPrice","archivedAt")
  VALUES ('stock-active','Sample','STOCK-1','stock-cat',10,10.10,25,null),
         ('stock-archived','Old','STOCK-2','stock-cat',10,50,70,now()),
         ('stock-zero','Free','STOCK-3','stock-cat',0,0,0,null);
  ASSERT (SELECT "lowStockThreshold" FROM public."Product" WHERE id = 'stock-active') = 10;
  BEGIN
    UPDATE public."Product" SET "lowStockThreshold" = -1 WHERE id = 'stock-active';
    RAISE EXCEPTION 'Negative threshold accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;

  result := public.receive_direct_stock('stock-root', request_id, 'stock-active', 5, 'initial');
  ASSERT result->>'id' IS NOT NULL, result::text;
  ASSERT public.receive_direct_stock('stock-root', request_id, 'stock-active', 5, 'initial') = result;
  ASSERT public.receive_direct_stock('stock-root', request_id, 'stock-active', 9, 'initial')->>'error' = 'incoming_request_conflict';
  ASSERT public.receive_direct_stock('stock-root', gen_random_uuid(), 'stock-archived', 9, null)->>'error' = 'invalid_product';
  ASSERT public.receive_direct_stock('stock-reader', gen_random_uuid(), 'stock-active', 5, null)->>'error' = 'forbidden';
  ASSERT (SELECT sum(quantity) FROM public."Inventory" WHERE "productId"='stock-active') = 5;
  ASSERT (SELECT "supplierId" IS NULL FROM public."Transaction" WHERE id = result->>'id');

  ASSERT public.bulk_product_prices('stock-reader',5,'ALL',null)->>'error' = 'forbidden';
  ASSERT public.bulk_product_prices('stock-root',-101,'ALL',null)->>'error' = 'invalid_prices';
  preview := public.bulk_product_prices('stock-root',5,'ALL',null);
  ASSERT preview->>'token' IS NOT NULL, preview::text;
  ASSERT NOT EXISTS (SELECT FROM jsonb_array_elements(preview->'changes') p WHERE p->>'id' IN ('stock-archived','stock-zero'));
  ASSERT EXISTS (SELECT FROM jsonb_array_elements(preview->'changes') p WHERE p->>'id' = 'stock-active'
    AND (p->'previous'->>0)::numeric = 10.10 AND (p->'next'->>0)::numeric = 10.61 AND (p->'next'->>1)::numeric = 26.25);
  ASSERT (SELECT "baseSellingPrice" FROM public."Product" WHERE id='stock-active') = 10.10;
  UPDATE public."Product" SET "retailPrice" = 30 WHERE id = 'stock-active';
  ASSERT public.bulk_product_prices('stock-root',5,'ALL',preview->>'token')->>'error' = 'stale_prices';
  preview := public.bulk_product_prices('stock-root',5,'BASE',null);
  result := public.bulk_product_prices('stock-root',5,'BASE',preview->>'token');
  ASSERT (result->>'count')::integer = jsonb_array_length(preview->'changes'), result::text;
  ASSERT (SELECT "baseSellingPrice"=10.61 AND "retailPrice"=30 AND "costPrice"=10 FROM public."Product" WHERE id='stock-active');
  ASSERT public.bulk_product_prices('stock-root',5,'BASE',preview->>'token')->>'error' = 'stale_prices';
  ASSERT (SELECT "baseSellingPrice" FROM public."Product" WHERE id='stock-archived') = 50;

  INSERT INTO public."Customer"(id,name,phone,"updatedAt") VALUES ('stock-phone','Phone fixture','+٢٠ ١٠-١٢٣٤ ٥٦٧٨',now());
  ASSERT EXISTS (SELECT 1 FROM public.search_customer_records('01012345678','01012345678') WHERE id='stock-phone');
END;
$$;
ROLLBACK;
