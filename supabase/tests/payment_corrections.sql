BEGIN;
DO $$
DECLARE
  receipt jsonb;
  payment jsonb;
  quote jsonb;
  result jsonb;
  sale jsonb;
  later_sale jsonb;
  customer_payment_id text;
  request jsonb;
BEGIN
  INSERT INTO public."User"(id,username,password,role,"updatedAt") VALUES
  ('ledger-admin','ledger-admin','fixture','ROOT',now()), ('ledger-reader','ledger-reader','fixture','READ_ONLY',now());
  INSERT INTO public."Location"(id,name,type) VALUES ('ledger-store','Warehouse','WAREHOUSE');
  INSERT INTO public."Category"(id,name) VALUES ('ledger-cat','Fixtures');
  INSERT INTO public."Product"(id,name,sku,"categoryId","costPrice","baseSellingPrice")
  VALUES ('ledger-item','Fixture part','LG-1','ledger-cat',10,50);
  INSERT INTO public."Supplier"(id,name,"updatedAt") VALUES ('ledger-supplier','Fixture supplier',now());
  INSERT INTO public."Customer"(id,name,"updatedAt") VALUES ('ledger-buyer','Fixture buyer',now());
  receipt := public.record_supplier_stock_receipt('ledger-admin','ledger-A','SUPPLIER_SUPPLY','{
    "supplierId":"ledger-supplier","amount":100,"settlementMode":"UNPAID",
    "stock":{"items":[{"productId":"ledger-item","quantity":10}]}
  }');
  ASSERT receipt->>'transactionId' IS NOT NULL, receipt::text;
  payment := public.record_supplier_ledger_entry('ledger-admin','ledger-pay','SUPPLIER_PAYMENT',
    '{"supplierId":"ledger-supplier","amount":80,"method":"CASH"}');
  ASSERT (payment->>'remainingBalance')::numeric = 20, payment::text;
  receipt := public.record_supplier_stock_receipt('ledger-admin','ledger-B','SUPPLIER_SUPPLY','{
    "supplierId":"ledger-supplier","amount":200,"settlementMode":"UNPAID",
    "stock":{"items":[{"productId":"ledger-item","quantity":10}]}
  }');
  quote := public.correct_supplier_receipt('ledger-admin','ledger-A',NULL);
  result := public.correct_supplier_receipt('ledger-admin','ledger-A',jsonb_build_object(
    'version',quote->>'version','name','Fixture supplier','phone','','totalAmount',70,'prices','[]'::jsonb));
  ASSERT result->>'error' = 'supplier_history_conflict', result::text;
  result := public.manage_order_draft('ledger-admin','supplier','ledger-A','begin',NULL);
  ASSERT result->>'error' = 'supplier_history_conflict', result::text;
  ASSERT (SELECT balance FROM public."Supplier" WHERE id='ledger-supplier') = 220;
  ASSERT (SELECT quantity FROM public."Inventory" WHERE "productId"='ledger-item') = 20;
  ASSERT (SELECT (reason::jsonb->>'remainingBalance')::numeric FROM public."AuditLog" WHERE id='ledger-pay')=20;

  quote := public.manage_payment_correction('ledger-admin','supplier','ledger-pay',NULL);
  ASSERT (quote->>'amount')::numeric=80, quote::text;
  result := public.manage_payment_correction('ledger-reader','supplier','ledger-pay',NULL);
  ASSERT result->>'error'='forbidden', result::text;
  request := jsonb_build_object('operation','edit','version',quote->>'version','amount',60,'method','TRANSFER','date','2026-12-01','notes','fixture');
  result := public.manage_payment_correction('ledger-admin','supplier','ledger-pay',request);
  ASSERT (result->>'balance')::numeric=240, result::text;
  result := public.manage_payment_correction('ledger-admin','supplier','ledger-pay',request);
  ASSERT (result->>'balance')::numeric=240, result::text;
  ASSERT (SELECT (reason::jsonb->>'previousBalance')::numeric FROM public."AuditLog" WHERE id='ledger-B')=40;
  quote := public.manage_payment_correction('ledger-admin','supplier','ledger-pay',NULL);
  ASSERT quote->>'date'='2026-12-01', quote::text;
  request := jsonb_build_object('operation','cancel','version',quote->>'version');
  result := public.manage_payment_correction('ledger-admin','supplier','ledger-pay',request);
  ASSERT (result->>'balance')::numeric=300, result::text;
  ASSERT NOT (SELECT status FROM public."AuditLog" WHERE id='ledger-pay');
  result := public.record_supplier_ledger_entry('ledger-admin','ledger-pay','SUPPLIER_PAYMENT',
    '{"supplierId":"ledger-supplier","amount":80,"method":"CASH"}');
  ASSERT result->>'error'='invalid_entry', result::text;

  sale := public.create_sale_order('ledger-admin','{"customerId":"ledger-buyer","method":"CREDIT","amountPaid":0,
    "items":[{"productId":"ledger-item","quantity":2,"unitPrice":50}]}');
  ASSERT sale->>'id' IS NOT NULL, sale::text;
  PERFORM pg_sleep(.006);
  payment := public.post_customer_payment('ledger-admin','{"customerId":"ledger-buyer","amount":40,"previousBalance":100,"method":"CASH"}');
  ASSERT (payment->>'remainingBalance')::numeric=60, payment::text;
  SELECT id INTO customer_payment_id FROM public."AuditLog" WHERE action='CUSTOMER_PAYMENT';
  PERFORM pg_sleep(.006);
  later_sale := public.create_sale_order('ledger-admin','{"customerId":"ledger-buyer","method":"CREDIT","amountPaid":0,
    "items":[{"productId":"ledger-item","quantity":1,"unitPrice":50}]}');
  ASSERT later_sale->>'id' IS NOT NULL, later_sale::text;
  quote := public.manage_payment_correction('ledger-admin','customer',customer_payment_id,NULL);
  request := jsonb_build_object('operation','edit','version',quote->>'version','amount',55,'method','CASH');
  result := public.manage_payment_correction('ledger-admin','customer',customer_payment_id,request);
  ASSERT (result->>'balance')::numeric=95, result::text;
  ASSERT (SELECT "currentBalance" FROM public."Invoice" WHERE id=later_sale->>'id')=95;
  ASSERT (SELECT "previousBalance" FROM public."Invoice" WHERE id=later_sale->>'id')=45;
  quote := public.manage_payment_correction('ledger-admin','customer',customer_payment_id,NULL);
  result := public.manage_payment_correction('ledger-admin','customer',customer_payment_id,
    jsonb_build_object('operation','cancel','version',quote->>'version'));
  ASSERT (result->>'balance')::numeric=150, result::text;
  ASSERT (SELECT "currentBalance" FROM public."Invoice" WHERE id=later_sale->>'id')=150;
  ASSERT (SELECT quantity FROM public."Inventory" WHERE "productId"='ledger-item')=17;
  ASSERT (SELECT balance FROM public."Supplier" WHERE id='ledger-supplier')=300;
END;
$$;
ROLLBACK;
