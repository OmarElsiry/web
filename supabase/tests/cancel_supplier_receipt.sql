BEGIN;

CREATE FUNCTION pg_temp.receipt(p_id text, supplier text, product text, qty integer, total numeric)
RETURNS jsonb LANGUAGE sql AS $$
  SELECT public.record_supplier_stock_receipt('fixture-admin', p_id, 'SUPPLIER_SUPPLY',
    jsonb_build_object('supplierId', supplier, 'amount', total, 'settlementMode', 'UNPAID',
      'stock', jsonb_build_object('items', jsonb_build_array(jsonb_build_object('productId', product, 'quantity', qty)))));
$$;

DO $$
DECLARE
  result jsonb;
  quote jsonb;
  earlier jsonb;
  affected jsonb;
BEGIN
  INSERT INTO "User"(id,username,password,role,"updatedAt")
  VALUES ('fixture-admin','fixture-admin','fixture','ROOT',now()), ('fixture-reader','fixture-reader','fixture','READ_ONLY',now());
  INSERT INTO "Location"(id,name,type) VALUES ('fixture-stock','Warehouse One','WAREHOUSE');
  INSERT INTO "Category"(id,name) VALUES ('fixture-group','Fixture');
  INSERT INTO "Product"(id,name,sku,"categoryId","costPrice","baseSellingPrice")
  VALUES ('fixture-a','Part A','A','fixture-group',10,30), ('fixture-b','Part B','B','fixture-group',10,30),
         ('fixture-c','Part C','C','fixture-group',10,30);
  INSERT INTO "Supplier"(id,name,"updatedAt")
  VALUES ('safe','Safe Supplier',now()),('sold','Sold Supplier',now()),
         ('paid','Paid Supplier',now()),('other-debt','Other Debt',now());

  result := pg_temp.receipt('safe-receipt','safe','fixture-a',10,100);
  ASSERT result->>'transactionId' IS NOT NULL, result::text;
  ASSERT public.cancel_supplier_receipt('fixture-reader','safe-receipt',NULL,false)->>'error'='forbidden';
  ASSERT NOT has_function_privilege('authenticated','public.cancel_supplier_receipt(text,text,text,boolean)','EXECUTE');
  quote := public.cancel_supplier_receipt('fixture-admin','safe-receipt',NULL,false);
  ASSERT quote->>'blocker' IS NULL AND quote->>'warehouse'='Warehouse One', quote::text;
  ASSERT (quote->>'balanceBefore')::numeric=100 AND (quote->>'balanceAfter')::numeric=0, quote::text;
  ASSERT (quote#>>'{stock,0,before}')::int=10 AND (quote#>>'{stock,0,after}')::int=0, quote::text;
  ASSERT (SELECT quantity FROM "Inventory" WHERE "productId"='fixture-a')=10;
  result := public.cancel_supplier_receipt('fixture-admin','safe-receipt',quote->>'version',false);
  ASSERT result->>'id'='safe-receipt', result::text;
  ASSERT public.cancel_supplier_receipt('fixture-admin','safe-receipt',quote->>'version',false)->>'id'='safe-receipt';
  ASSERT (SELECT quantity FROM "Inventory" WHERE "productId"='fixture-a')=0;
  ASSERT (SELECT balance FROM "Supplier" WHERE id='safe')=0;
  ASSERT NOT (SELECT status FROM "AuditLog" WHERE id='safe-receipt');
  ASSERT pg_temp.receipt('safe-receipt','safe','fixture-a',10,100)->>'error'='invalid_entry';

  result := pg_temp.receipt('sold-receipt','sold','fixture-b',10,100);
  ASSERT result->>'transactionId' IS NOT NULL, result::text;
  earlier := public.cancel_supplier_receipt('fixture-admin','sold-receipt',NULL,false);
  result := public.create_sale_order('fixture-admin','{"method":"CASH","items":[{"productId":"fixture-b","quantity":3,"unitPrice":30}]}');
  ASSERT result->>'id' IS NOT NULL, result::text;
  quote := public.cancel_supplier_receipt('fixture-admin','sold-receipt',NULL,false);
  ASSERT quote->>'blocker'='insufficient_stock' AND (quote#>>'{stock,0,before}')::int=7, quote::text;
  ASSERT public.cancel_supplier_receipt('fixture-admin','sold-receipt',earlier->>'version',false)->>'error'='receipt_changed';
  result := pg_temp.receipt('refill-receipt','sold','fixture-b',4,40);
  ASSERT result->>'transactionId' IS NOT NULL, result::text;
  quote := public.cancel_supplier_receipt('fixture-admin','sold-receipt',NULL,false);
  ASSERT quote->>'blocker'='supplier_receipt_stock_used', quote::text;
  ASSERT public.cancel_supplier_receipt('fixture-admin','sold-receipt',quote->>'version',false)->>'error'='supplier_receipt_stock_used';
  ASSERT (SELECT quantity FROM "Inventory" WHERE "productId"='fixture-b')=11;
  ASSERT (SELECT balance FROM "Supplier" WHERE id='sold')=140;

  result := pg_temp.receipt('paid-receipt','paid','fixture-c',10,100);
  ASSERT result->>'transactionId' IS NOT NULL, result::text;
  result := public.record_supplier_ledger_entry('fixture-admin','paid-payment','SUPPLIER_PAYMENT','{"supplierId":"paid","amount":80}');
  ASSERT (result->>'remainingBalance')::numeric=20, result::text;
  result := pg_temp.receipt('paid-later','paid','fixture-c',20,200);
  ASSERT result->>'transactionId' IS NOT NULL, result::text;
  quote := public.cancel_supplier_receipt('fixture-admin','paid-receipt',NULL,false);
  ASSERT quote->>'blocker'='supplier_history_conflict' AND (quote->>'balanceAfter')::numeric=120, quote::text;
  ASSERT public.cancel_supplier_receipt('fixture-admin','paid-receipt',quote->>'version',false)->>'error'='supplier_history_conflict';
  ASSERT (SELECT balance FROM "Supplier" WHERE id='paid')=220;
  ASSERT (SELECT (reason::jsonb->>'remainingBalance')::numeric FROM "AuditLog" WHERE id='paid-payment')=20;

  -- A later payment can remain valid when earlier debt covers it.
  result := pg_temp.receipt('before-other','other-debt','fixture-a',2,200);
  ASSERT result->>'transactionId' IS NOT NULL, result::text;
  result := pg_temp.receipt('cancel-other','other-debt','fixture-a',1,50);
  ASSERT result->>'transactionId' IS NOT NULL, result::text;
  result := public.record_supplier_ledger_entry('fixture-admin','other-payment','SUPPLIER_PAYMENT','{"supplierId":"other-debt","amount":40}');
  ASSERT (result->>'remainingBalance')::numeric=210, result::text;
  quote := public.cancel_supplier_receipt('fixture-admin','cancel-other',NULL,false);
  ASSERT quote->>'blocker' IS NULL AND (quote->>'balanceAfter')::numeric=160, quote::text;
  result := public.cancel_supplier_receipt('fixture-admin','cancel-other',quote->>'version',false);
  ASSERT result->>'id'='cancel-other', result::text;
  SELECT reason::jsonb INTO affected FROM "AuditLog" WHERE id='other-payment';
  ASSERT (affected->>'previousBalance')::numeric=200 AND (affected->>'remainingBalance')::numeric=160, affected::text;

  result := public.record_supplier_ledger_entry('fixture-admin','legacy-paid','SUPPLIER_SUPPLY',
    '{"supplierId":"safe","amount":70,"settlementMode":"PARTIAL","paid":20}');
  ASSERT (result->>'amountPaid')::numeric=20;
  quote := public.cancel_supplier_receipt('fixture-admin','legacy-paid',NULL,false);
  ASSERT jsonb_array_length(quote->'stock')=0;
  ASSERT public.cancel_supplier_receipt('fixture-admin','legacy-paid',quote->>'version',false)->>'error'='supplier_cancel_acknowledgement';
  ASSERT public.cancel_supplier_receipt('fixture-admin','legacy-paid',quote->>'version',true)->>'id'='legacy-paid';
END;
$$;
ROLLBACK;
