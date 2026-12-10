BEGIN;

DO $$
DECLARE
  actor text := 'correction-fixture-admin';
  reader text := 'correction-fixture-reader';
  supplier_id text;
  receipt jsonb;
  sale jsonb;
  original jsonb;
  request jsonb;
  result jsonb;
  corrected jsonb;
  inventory_before jsonb;
  movements_before jsonb;
  lines_before jsonb;
  invoices_before jsonb;
  receipt_date timestamp;
BEGIN
  IF has_function_privilege('anon', 'public.correct_supplier_receipt(text,text,jsonb)', 'EXECUTE')
    OR has_function_privilege('authenticated', 'public.correct_supplier_receipt(text,text,jsonb)', 'EXECUTE')
    OR NOT has_function_privilege('service_role', 'public.correct_supplier_receipt(text,text,jsonb)', 'EXECUTE')
  THEN RAISE EXCEPTION 'Unexpected receipt correction RPC grants'; END IF;

  INSERT INTO public."User" (id, username, password, role, "updatedAt") VALUES
    (actor, actor, 'fixture', 'ROOT', now()), (reader, reader, 'fixture', 'READ_ONLY', now());
  INSERT INTO public."Location" (id, name, type) VALUES ('correct-warehouse', 'Correction Warehouse', 'WAREHOUSE');
  INSERT INTO public."Category" (id, name) VALUES ('correct-category', 'Correction Category');
  INSERT INTO public."Product" (id, name, sku, "categoryId", "costPrice", "baseSellingPrice") VALUES
    ('correct-shirt', 'Shirt', 'CORRECT-SHIRT', 'correct-category', 25, 60);

  receipt := public.record_supplier_stock_receipt(actor, 'correct-receipt', 'SUPPLIER_SUPPLY', '{
    "newSupplierName": "Before correction", "newSupplierPhone": "01010000000", "amount": 250,
    "paid": 100, "settlementMode": "PARTIAL", "eventDate": "2026-11-21T10:30:00Z",
    "stock": {"locationId": "correct-warehouse", "items": [
      {"productId": "correct-shirt", "quantity": 6},
      {"productId": "correct-shirt", "quantity": 4}
    ]}
  }');
  supplier_id := receipt->>'supplierId';
  SELECT timestamp INTO receipt_date FROM public."AuditLog" WHERE id = 'correct-receipt';

  sale := public.create_sale_order(actor, '{
    "method": "CASH", "items": [{"productId": "correct-shirt", "quantity": 6, "unitPrice": 60}]
  }');
  IF sale ? 'error' THEN RAISE EXCEPTION 'Fixture sale failed: %', sale; END IF;
  -- Full withdrawal fails with only four of the original ten units in inventory.
  result := public.manage_order_draft(actor, 'supplier', 'correct-receipt', 'begin', NULL);
  IF result->>'error' IS DISTINCT FROM 'insufficient_stock' THEN
    RAISE EXCEPTION 'Expected full withdrawal to be blocked by sold stock: %', result;
  END IF;
  PERFORM pg_sleep(0.004);
  PERFORM public.record_supplier_ledger_entry(actor, 'correct-payment', 'SUPPLIER_PAYMENT',
    jsonb_build_object('supplierId', supplier_id, 'amount', 60));

  SELECT jsonb_agg(to_jsonb(row) ORDER BY id) INTO inventory_before FROM public."Inventory" AS row;
  SELECT jsonb_agg(to_jsonb(row) ORDER BY id) INTO movements_before FROM public."Transaction" AS row;
  SELECT jsonb_agg(to_jsonb(row) ORDER BY id) INTO lines_before FROM public."TransactionItem" AS row;
  SELECT jsonb_agg(to_jsonb(row) ORDER BY id) INTO invoices_before FROM public."Invoice" AS row;

  result := public.correct_supplier_receipt(reader, 'correct-receipt', NULL);
  IF result->>'error' IS DISTINCT FROM 'forbidden' THEN RAISE EXCEPTION 'Read-only account was allowed: %', result; END IF;

  original := public.correct_supplier_receipt(actor, 'correct-receipt', NULL);
  IF (original->'items'->0->>'quantity')::numeric IS DISTINCT FROM 10
    OR jsonb_array_length(original->'items') IS DISTINCT FROM 1
    OR original->'items'->0->>'unitPrice' IS NOT NULL
    OR (original->>'amountPaid')::numeric IS DISTINCT FROM 100
  THEN RAISE EXCEPTION 'Expected ten original units, grouped by SKU, with no invented price: %', original; END IF;

  request := jsonb_build_object('version', original->>'version', 'name', 'After correction', 'phone', '01110000000',
    'totalAmount', 310, 'prices', '[{"productId": "correct-shirt", "unitPrice": 31}]'::jsonb);
  result := public.correct_supplier_receipt(actor, 'correct-receipt',
    jsonb_set(request, '{prices,0,quantity}', '11'));
  IF result->>'error' IS DISTINCT FROM 'invalid_order' THEN RAISE EXCEPTION 'Quantity changes must be rejected: %', result; END IF;

  result := public.correct_supplier_receipt(actor, 'correct-receipt', request);
  corrected := public.correct_supplier_receipt(actor, 'correct-receipt', NULL);
  IF result->>'id' IS DISTINCT FROM 'correct-receipt'
    OR (corrected->>'totalAmount')::numeric IS DISTINCT FROM 310
    OR (corrected->>'amountPaid')::numeric IS DISTINCT FROM 100
    OR (corrected->'items'->0->>'unitPrice')::numeric IS DISTINCT FROM 31
    OR corrected->>'name' IS DISTINCT FROM 'After correction'
    OR corrected->>'phone' IS DISTINCT FROM '01110000000'
    OR (SELECT balance FROM public."Supplier" WHERE id = supplier_id) IS DISTINCT FROM 150
    OR (SELECT (reason::jsonb->>'remainingBalance')::numeric FROM public."AuditLog" WHERE id = 'correct-payment') IS DISTINCT FROM 150
    OR (SELECT (reason::jsonb->>'amountPaid')::numeric FROM public."AuditLog" WHERE id = 'correct-payment') IS DISTINCT FROM 60
    OR (SELECT reason::jsonb->>'transactionId' FROM public."AuditLog" WHERE id = 'correct-receipt') IS DISTINCT FROM receipt->>'transactionId'
    OR (SELECT reason::jsonb->>'supplierName' FROM public."AuditLog" WHERE id = 'correct-receipt') IS DISTINCT FROM 'After correction'
    OR (SELECT timestamp FROM public."AuditLog" WHERE id = 'correct-receipt') IS DISTINCT FROM receipt_date
  THEN RAISE EXCEPTION 'Correction or resulting balances inconsistent: % %', result, corrected; END IF;

  result := public.correct_supplier_receipt(actor, 'correct-receipt', request);
  IF result->>'error' IS DISTINCT FROM 'receipt_changed'
    OR (SELECT balance FROM public."Supplier" WHERE id = supplier_id) IS DISTINCT FROM 150
  THEN RAISE EXCEPTION 'Stale request was not rejected without applying the difference twice: %', result; END IF;

  request := request || jsonb_build_object('version', corrected->>'version', 'totalAmount', 150,
    'name', 'Must not change', 'prices', '[]'::jsonb);
  result := public.correct_supplier_receipt(actor, 'correct-receipt', request);
  IF result->>'error' IS DISTINCT FROM 'receipt_already_paid'
    OR (SELECT name FROM public."Supplier" WHERE id = supplier_id) IS DISTINCT FROM 'After correction'
  THEN RAISE EXCEPTION 'Overpayment protection did not preserve data: %', result; END IF;

  request := request || jsonb_build_object('totalAmount', 310, 'name', 'Contact only');
  result := public.correct_supplier_receipt(actor, 'correct-receipt', request);
  IF result->>'id' IS DISTINCT FROM 'correct-receipt'
    OR (SELECT balance FROM public."Supplier" WHERE id = supplier_id) IS DISTINCT FROM 150
    OR (SELECT name FROM public."Supplier" WHERE id = supplier_id) IS DISTINCT FROM 'Contact only'
    OR (SELECT "costPrice" FROM public."Product" WHERE id = 'correct-shirt') IS DISTINCT FROM 25
    OR (SELECT jsonb_agg(to_jsonb(row) ORDER BY id) FROM public."Inventory" AS row) IS DISTINCT FROM inventory_before
    OR (SELECT jsonb_agg(to_jsonb(row) ORDER BY id) FROM public."Transaction" AS row) IS DISTINCT FROM movements_before
    OR (SELECT jsonb_agg(to_jsonb(row) ORDER BY id) FROM public."TransactionItem" AS row) IS DISTINCT FROM lines_before
    OR (SELECT jsonb_agg(to_jsonb(row) ORDER BY id) FROM public."Invoice" AS row) IS DISTINCT FROM invoices_before
  THEN RAISE EXCEPTION 'Correction changed inventory, movements, sale, or the catalog: %', result; END IF;

  corrected := public.correct_supplier_receipt(actor, 'correct-receipt', NULL);
  request := request || jsonb_build_object('version', corrected->>'version', 'totalAmount', 290,
    'prices', '[{"productId": "correct-shirt", "unitPrice": 29}]'::jsonb);
  result := public.correct_supplier_receipt(actor, 'correct-receipt', request);
  IF result->>'id' IS DISTINCT FROM 'correct-receipt'
    OR (SELECT balance FROM public."Supplier" WHERE id = supplier_id) IS DISTINCT FROM 130
    OR (SELECT quantity FROM public."Inventory" WHERE "productId" = 'correct-shirt') IS DISTINCT FROM 4
  THEN RAISE EXCEPTION 'A valid price reduction should only change the supplier balance: %', result; END IF;
END;
$$;

ROLLBACK;
