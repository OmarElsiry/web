BEGIN;
DO $$
DECLARE
  receipt jsonb;
  sale jsonb;
  old_preview jsonb;
  preview jsonb;
  payload jsonb;
  result jsonb;
BEGIN
  INSERT INTO "User"(id,username,password,role,"updatedAt")
  VALUES ('return-user','return-user','fixture','ROOT',now()), ('return-reader','return-reader','fixture','READ_ONLY',now());
  INSERT INTO "Location"(id,name,type) VALUES ('return-warehouse','Warehouse One','WAREHOUSE');
  INSERT INTO "Category"(id,name) VALUES ('return-category','Fixtures');
  INSERT INTO "Product"(id,name,sku,"categoryId","costPrice","baseSellingPrice")
  VALUES ('return-item','Return fixture','RETURN-FIXTURE','return-category',25,60);
  INSERT INTO "Supplier"(id,name,"updatedAt") VALUES ('return-supplier','Fixture supplier',now());
  receipt := public.record_supplier_stock_receipt('return-user','return-receipt','SUPPLIER_SUPPLY','{
    "supplierId":"return-supplier","amount":250,"settlementMode":"PARTIAL","paid":100,
    "stock":{"items":[{"productId":"return-item","quantity":10}]}
  }');
  ASSERT receipt->>'transactionId' IS NOT NULL, receipt::text;
  old_preview := public.manage_supplier_return('return-user','return-receipt',NULL);
  ASSERT (old_preview#>>'{lines,0,available}')::int=10, old_preview::text;
  sale := public.create_sale_order('return-user','{"method":"CASH","items":[{"productId":"return-item","quantity":6,"unitPrice":60}]}');
  ASSERT sale->>'id' IS NOT NULL, sale::text;
  preview := public.manage_supplier_return('return-user','return-receipt',NULL);
  ASSERT (preview#>>'{lines,0,available}')::int=4 AND (preview->>'balance')::numeric=150, preview::text;
  ASSERT (SELECT quantity FROM "Inventory" WHERE "productId"='return-item')=4;
  receipt := public.record_supplier_stock_receipt('return-user','return-replenishment','SUPPLIER_SUPPLY','{
    "supplierId":"return-supplier","amount":50,"settlementMode":"FULL",
    "stock":{"items":[{"productId":"return-item","quantity":2}]}
  }');
  ASSERT receipt->>'transactionId' IS NOT NULL, receipt::text;
  preview := public.manage_supplier_return('return-user','return-receipt',NULL);
  ASSERT (preview#>>'{lines,0,available}')::int=4 AND (preview#>>'{lines,0,stock}')::int=6, preview::text;
  payload := jsonb_build_object('requestId',gen_random_uuid(),'version',old_preview->>'version','amount',100,
    'recoverOutside',false,'items','[{"productId":"return-item","quantity":4}]'::jsonb);
  ASSERT public.manage_supplier_return('return-reader','return-receipt',payload)->>'error'='forbidden';
  ASSERT public.manage_supplier_return('return-user','return-receipt',payload)->>'error'='receipt_changed';
  payload := payload || jsonb_build_object('version',preview->>'version');
  result := public.manage_supplier_return('return-user','return-receipt',
    jsonb_set(payload,'{items,0,quantity}',to_jsonb(5)));
  ASSERT result->>'error'='invalid_supplier_return', result::text;
  result := public.manage_supplier_return('return-user','return-receipt',payload);
  ASSERT result->>'id' IS NOT NULL, result::text;
  ASSERT public.manage_supplier_return('return-user','return-receipt',payload)->>'id'=result->>'id';
  ASSERT (SELECT quantity FROM "Inventory" WHERE "productId"='return-item')=2;
  ASSERT (SELECT balance FROM "Supplier" WHERE id='return-supplier')=50;
  ASSERT (SELECT count(*) FROM "AuditLog" WHERE action='SUPPLIER_RETURN')=1;
  ASSERT (SELECT "totalAmount" FROM "Invoice" WHERE id=sale->>'id')=360;
  ASSERT public.cancel_supplier_receipt('return-user','return-receipt',NULL,false)->>'error'='receipt_has_supplier_returns';
  ASSERT public.manage_order_draft('return-user','supplier','return-receipt','begin',NULL)->>'error' IN ('insufficient_stock','receipt_has_supplier_returns');

  -- With the receipt already paid, a confirmed outside recovery leaves payable at zero.
  INSERT INTO "Supplier"(id,name,"updatedAt") VALUES ('return-paid-supplier','Paid supplier',now());
  receipt := public.record_supplier_stock_receipt('return-user','return-paid','SUPPLIER_SUPPLY','{
    "supplierId":"return-paid-supplier","amount":50,"settlementMode":"FULL",
    "stock":{"items":[{"productId":"return-item","quantity":2}]}
  }');
  ASSERT receipt->>'transactionId' IS NOT NULL, receipt::text;
  preview := public.manage_supplier_return('return-user','return-paid',NULL);
  payload := jsonb_build_object('requestId',gen_random_uuid(),'version',preview->>'version','amount',25,
    'recoverOutside',false,'items','[{"productId":"return-item","quantity":1}]'::jsonb);
  ASSERT public.manage_supplier_return('return-user','return-paid',payload)->>'error'='supplier_return_cash_acknowledgement';
  result := public.manage_supplier_return('return-user','return-paid',payload || '{"recoverOutside":true}');
  ASSERT result->>'id' IS NOT NULL, result::text;
  ASSERT (SELECT balance FROM "Supplier" WHERE id='return-paid-supplier')=0;
  ASSERT (SELECT reason::jsonb->>'cashRecovery' FROM "AuditLog" WHERE id=result->>'id')::numeric=25;
END;
$$;
ROLLBACK;
