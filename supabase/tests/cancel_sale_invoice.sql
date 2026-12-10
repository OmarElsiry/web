BEGIN;

CREATE FUNCTION pg_temp.cancel_test_sale(p_customer text, p_qty integer, p_paid numeric)
RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  sale jsonb;
BEGIN
  sale := public.create_sale_order('cancel-admin', jsonb_build_object(
    'customerId', p_customer, 'method', 'CREDIT', 'amountPaid', p_paid,
    'items', jsonb_build_array(jsonb_build_object('productId','cancel-item','quantity',p_qty,'unitPrice',60))
  ));
  IF sale->>'id' IS NULL THEN RAISE EXCEPTION 'Could not create sale fixture: %', sale; END IF;
  RETURN sale->>'id';
END;
$$;

CREATE FUNCTION pg_temp.cancel_test_fail_discard()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.action = 'ORDER_EDIT_DISCARDED' THEN RAISE EXCEPTION 'simulated audit failure'; END IF;
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  target text;
  later text;
  linked_movement text;
  blocked text;
  quote jsonb;
  result jsonb;
  inventory_before integer;
  customer_before numeric;
BEGIN
  IF has_function_privilege('anon', 'public.cancel_sale_invoice(text,text,text,boolean)', 'EXECUTE')
    OR has_function_privilege('authenticated', 'public.cancel_sale_invoice(text,text,text,boolean)', 'EXECUTE')
    OR NOT has_function_privilege('service_role', 'public.cancel_sale_invoice(text,text,text,boolean)', 'EXECUTE')
  THEN RAISE EXCEPTION 'Unexpected cancellation RPC grants'; END IF;

  INSERT INTO "User"(id,username,password,role,"updatedAt") VALUES
    ('cancel-admin','cancel-admin','fixture','ROOT',now()),
    ('cancel-reader','cancel-reader','fixture','READ_ONLY',now());
  INSERT INTO "Customer"(id,name,"updatedAt") VALUES
    ('cancel-customer','Cancellation customer',now()), ('blocked-customer','Blocked customer',now());
  INSERT INTO "Category"(id,name) VALUES ('cancel-category','Cancel test goods');
  INSERT INTO "Product"(id,name,sku,"categoryId","costPrice","baseSellingPrice")
  VALUES ('cancel-item','Cancel test item','CANCEL-TEST','cancel-category',25,60);
  INSERT INTO "Location"(id,name,type) VALUES ('cancel-vehicle','A Vehicle','VEHICLE'),('cancel-store','Warehouse One','WAREHOUSE');
  INSERT INTO "Inventory"(id,"productId","locationId",quantity) VALUES ('cancel-van-stock','cancel-item','cancel-vehicle',7);
  INSERT INTO "Supplier"(id,name,"updatedAt") VALUES ('cancel-supplier','Cancel supplier',now());
  result := public.record_supplier_stock_receipt('cancel-admin','cancel-receipt','SUPPLIER_SUPPLY','{
    "supplierId":"cancel-supplier","amount":500,"paid":100,"settlementMode":"PARTIAL",
    "stock":{"items":[{"productId":"cancel-item","quantity":20}]}
  }');
  IF result->>'transactionId' IS NULL THEN RAISE EXCEPTION 'Receipt setup failed: %', result; END IF;

  target := pg_temp.cancel_test_sale('cancel-customer', 6, 120);
  PERFORM pg_sleep(.008);
  later := pg_temp.cancel_test_sale('cancel-customer', 2, 0);
  SELECT id INTO linked_movement FROM "Transaction" WHERE notes = 'Invoice #' || target;
  quote := public.cancel_sale_invoice('cancel-admin',target,NULL,false);
  IF quote->>'version' IS NULL OR (quote->>'amountPaid')::numeric <> 120
    OR (SELECT quantity FROM "Inventory" WHERE "locationId"='cancel-store') <> 12
    OR EXISTS (SELECT 1 FROM "AuditLog" WHERE id = 'order-draft:sale:' || target)
  THEN RAISE EXCEPTION 'Quote must be read-only: %', quote; END IF;

  result := public.cancel_sale_invoice('cancel-reader',target,quote->>'version',true);
  IF result->>'error' IS DISTINCT FROM 'forbidden' THEN RAISE EXCEPTION 'Reader allowed: %', result; END IF;
  result := public.cancel_sale_invoice('cancel-admin',target,quote->>'version',false);
  IF result->>'error' IS DISTINCT FROM 'cancel_payment_acknowledgement' THEN RAISE EXCEPTION 'Missing payment acknowledgment: %', result; END IF;
  result := public.cancel_sale_invoice('cancel-admin',target,repeat('f',32),true);
  IF result->>'error' IS DISTINCT FROM 'invoice_changed' THEN RAISE EXCEPTION 'Stale quote was accepted: %', result; END IF;

  CREATE TRIGGER cancel_test_fail_discard BEFORE UPDATE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION pg_temp.cancel_test_fail_discard();
  result := public.cancel_sale_invoice('cancel-admin',target,quote->>'version',true);
  IF result->>'error' IS DISTINCT FROM 'save_failed'
    OR (SELECT quantity FROM "Inventory" WHERE "locationId"='cancel-store') <> 12
    OR (SELECT balance FROM "Customer" WHERE id='cancel-customer') <> 360
    OR NOT EXISTS (SELECT 1 FROM "Invoice" WHERE id=target)
    OR EXISTS (SELECT 1 FROM "AuditLog" WHERE id = 'order-draft:sale:' || target)
  THEN RAISE EXCEPTION 'Failure between withdrawing and discarding must roll back: %', result; END IF;
  DROP TRIGGER cancel_test_fail_discard ON "AuditLog";

  result := public.cancel_sale_invoice('cancel-admin',target,quote->>'version',true);
  IF result->>'id' IS DISTINCT FROM target THEN RAISE EXCEPTION 'Cancellation did not succeed: %', result; END IF;
  result := public.cancel_sale_invoice('cancel-admin',target,quote->>'version',true);
  IF result->>'id' IS DISTINCT FROM target
    OR EXISTS (SELECT 1 FROM "Invoice" WHERE id=target)
    OR EXISTS (SELECT 1 FROM "Transaction" WHERE id=linked_movement)
    OR (SELECT quantity FROM "Inventory" WHERE "locationId"='cancel-store') <> 18
    OR (SELECT quantity FROM "Inventory" WHERE "locationId"='cancel-vehicle') <> 7
    OR (SELECT balance FROM "Supplier" WHERE id='cancel-supplier') <> 400
    OR (SELECT balance FROM "Customer" WHERE id='cancel-customer') <> 120
    OR (SELECT "previousBalance" FROM "Invoice" WHERE id=later) <> 0
    OR (SELECT "currentBalance" FROM "Invoice" WHERE id=later) <> 120
    OR NOT EXISTS (SELECT 1 FROM "AuditLog" WHERE id = 'order-draft:sale:' || target AND action='ORDER_EDIT_DISCARDED'
      AND (reason::jsonb->>'paymentAcknowledged')::boolean AND (reason::jsonb->>'amountPaid')::numeric=120)
  THEN RAISE EXCEPTION 'Incorrect stock, ledger, or audit after cancellation/retry: %', result; END IF;

  blocked := pg_temp.cancel_test_sale('blocked-customer',2,0);
  quote := public.cancel_sale_invoice('cancel-admin',blocked,NULL,false);
  PERFORM pg_sleep(.008);
  result := public.post_customer_payment('cancel-admin','{
    "customerId":"blocked-customer","amount":30,"previousBalance":120,"method":"CASH"
  }');
  IF result ? 'error' THEN RAISE EXCEPTION 'Payment fixture failed: %', result; END IF;
  SELECT quantity INTO inventory_before FROM "Inventory" WHERE "locationId"='cancel-store';
  SELECT balance INTO customer_before FROM "Customer" WHERE id='blocked-customer';
  result := public.cancel_sale_invoice('cancel-admin',blocked,quote->>'version',false);
  IF result->>'error' IS DISTINCT FROM 'cancel_payment_history'
    OR (SELECT quantity FROM "Inventory" WHERE "locationId"='cancel-store') <> inventory_before
    OR (SELECT balance FROM "Customer" WHERE id='blocked-customer') <> customer_before
  THEN RAISE EXCEPTION 'A later unallocated payment must block cancellation: %', result; END IF;

  INSERT INTO "Refund"(id,"invoiceId","userId","totalAmount") VALUES ('cancel-linked-refund',later,'cancel-admin',60);
  result := public.cancel_sale_invoice('cancel-admin',later,NULL,false);
  IF result->>'error' IS DISTINCT FROM 'has_refunds' THEN RAISE EXCEPTION 'A linked refund must block cancellation: %', result; END IF;
  DELETE FROM "Refund" WHERE id='cancel-linked-refund';

  UPDATE "TransactionItem" SET quantity=99 WHERE "transactionId"=(SELECT id FROM "Transaction" WHERE notes='Invoice #' || later);
  result := public.cancel_sale_invoice('cancel-admin',later,NULL,false);
  IF result->>'error' IS DISTINCT FROM 'sale_movement_missing' THEN RAISE EXCEPTION 'Mismatched movement must block cancellation: %', result; END IF;
  UPDATE "TransactionItem" SET quantity=2 WHERE "transactionId"=(SELECT id FROM "Transaction" WHERE notes='Invoice #' || later);

  result := public.manage_order_draft('cancel-admin','sale',later,'begin',NULL);
  IF result->'original' IS NULL THEN RAISE EXCEPTION 'Draft fixture failed: %', result; END IF;
  result := public.cancel_sale_invoice('cancel-admin',later,NULL,false);
  IF result->>'error' IS DISTINCT FROM 'invoice_edit_in_progress'
    OR NOT EXISTS (SELECT 1 FROM "AuditLog" WHERE id='order-draft:sale:' || later AND action='ORDER_EDIT_DRAFT')
  THEN RAISE EXCEPTION 'Cancellation must not silently discard an open draft: %', result; END IF;
END;
$$;

ROLLBACK;
