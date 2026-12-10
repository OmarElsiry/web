BEGIN;

DO $$
DECLARE
  root_id text := 'edit-test-root';
  viewer_id text := 'edit-test-reader';
  location_id text := 'edit-test-warehouse';
  first_product text := 'edit-test-shirt';
  second_product text := 'edit-test-trousers';
  customer_id text;
  supplier_id text;
  sale jsonb;
  original jsonb;
  second_sale jsonb;
  next_sale jsonb;
  receipt jsonb;
  purchase jsonb;
  saved jsonb;
  payload jsonb;
  date_before timestamp;
  result jsonb;
BEGIN
  INSERT INTO public."User" (id, username, password, role, "updatedAt") VALUES
    (root_id, root_id, 'fixture', 'ROOT', now()), (viewer_id, viewer_id, 'fixture', 'READ_ONLY', now());
  INSERT INTO public."Location" (id, name, type) VALUES (location_id, 'Edit Test Warehouse', 'WAREHOUSE');
  INSERT INTO public."Category" (id, name) VALUES ('edit-test-category', 'Edit Test Category');
  INSERT INTO public."Product" (id, name, sku, "categoryId", "costPrice", "baseSellingPrice") VALUES
    (first_product, 'Shirt', 'EDIT-SHIRT', 'edit-test-category', 60, 100),
    (second_product, 'Trousers', 'EDIT-TROUSERS', 'edit-test-category', 80, 125);
  INSERT INTO public."Inventory" (id, "productId", "locationId", quantity) VALUES
    ('edit-test-stock-first', first_product, location_id, 10),
    ('edit-test-stock-second', second_product, location_id, 20);

  payload := jsonb_build_object(
    'name', 'Edit Test Buyer', 'phone', '1111', 'method', 'CREDIT', 'amountPaid', 20,
    'items', jsonb_build_array(
      jsonb_build_object('productId', first_product, 'quantity', 2, 'unitPrice', 100),
      jsonb_build_object('productId', second_product, 'quantity', 1, 'unitPrice', 120)
    )
  );
  sale := public.create_sale_order(root_id, payload);
  IF sale ? 'error' THEN RAISE EXCEPTION 'Sale failed: %', sale; END IF;
  customer_id := sale->>'customerId';
  date_before := (sale->>'date')::timestamp;
  -- Exercise legacy linkage using the original matching stock quantities.
  UPDATE public."Transaction" SET notes = NULL WHERE notes = 'Invoice #' || (sale->>'id');

  result := public.post_customer_payment(root_id, jsonb_build_object(
    'customerId', customer_id, 'amount', 50, 'previousBalance', 300, 'method', 'CASH'
  ));
  IF (result->>'remainingBalance')::numeric IS DISTINCT FROM 250 THEN
    RAISE EXCEPTION 'Expected a partial customer payment, got %', result;
  END IF;
  -- AuditLog's transaction timestamp can precede the sale clock in this shared test transaction.
  UPDATE public."AuditLog" SET timestamp = date_before + interval '1 millisecond' WHERE action = 'CUSTOMER_PAYMENT';
  PERFORM pg_sleep(0.005);
  second_sale := public.create_sale_order(root_id, jsonb_build_object(
    'name', 'Edit Test Buyer', 'customerId', customer_id, 'method', 'CREDIT',
    'items', jsonb_build_array(jsonb_build_object('productId', first_product, 'quantity', 1, 'unitPrice', 80))
  ));
  IF (second_sale->>'currentBalance')::numeric IS DISTINCT FROM 330 THEN
    RAISE EXCEPTION 'Expected a later sale, got %', second_sale;
  END IF;

  result := public.manage_order_draft(viewer_id, 'sale', sale->>'id', 'begin', NULL);
  IF result->>'error' IS DISTINCT FROM 'forbidden' THEN RAISE EXCEPTION 'Read-only withdrawal was allowed'; END IF;

  original := public.manage_order_draft(root_id, 'sale', sale->>'id', 'begin', NULL);
  IF original->'original'->>'date' IS DISTINCT FROM sale->>'date'
    OR EXISTS (SELECT 1 FROM public."Invoice" WHERE id = sale->>'id')
    OR (SELECT quantity FROM public."Inventory" WHERE "productId" = first_product) IS DISTINCT FROM 9
    OR (SELECT quantity FROM public."Inventory" WHERE "productId" = second_product) IS DISTINCT FROM 20
    OR (SELECT balance FROM public."Customer" WHERE id = customer_id) IS DISTINCT FROM 30
    OR (SELECT "previousBalance" FROM public."Invoice" WHERE id = second_sale->>'id') IS DISTINCT FROM -50
  THEN RAISE EXCEPTION 'Withdrawal did not restore stock or preserve payments: %', original; END IF;

  result := public.post_customer_payment(root_id, jsonb_build_object(
    'customerId', customer_id, 'amount', 10, 'previousBalance', 330, 'method', 'CASH'
  ));
  IF result->>'error' IS DISTINCT FROM 'balance_changed' THEN RAISE EXCEPTION 'Stale payment was accepted: %', result; END IF;

  result := public.manage_order_draft(root_id, 'sale', sale->>'id', 'begin', NULL);
  IF result IS DISTINCT FROM original THEN RAISE EXCEPTION 'Withdrawal retry changed the draft'; END IF;

  payload := payload || jsonb_build_object(
    'name', 'Corrected Buyer', 'phone', '2222', 'amountPaid', 30,
    'items', jsonb_build_array(
      jsonb_build_object('productId', first_product, 'quantity', 30, 'unitPrice', 67.5)
    )
  );
  result := public.manage_order_draft(root_id, 'sale', sale->>'id', 'save', payload);
  IF result->>'error' IS DISTINCT FROM 'insufficient_stock'
    OR (SELECT name FROM public."Customer" WHERE id = customer_id) IS DISTINCT FROM 'Edit Test Buyer'
    OR public.manage_order_draft(root_id, 'sale', sale->>'id', 'read', NULL) IS DISTINCT FROM original
  THEN RAISE EXCEPTION 'Failed replacement changed inventory, customer or draft: %', result; END IF;

  payload := jsonb_set(payload, '{items,0,quantity}', '2');
  next_sale := public.manage_order_draft(root_id, 'sale', sale->>'id', 'save', payload);
  IF next_sale->>'id' IS NULL OR next_sale->>'id' = sale->>'id'
    OR (SELECT date FROM public."Invoice" WHERE id = next_sale->>'id') IS DISTINCT FROM date_before
    OR (SELECT "totalAmount" FROM public."Invoice" WHERE id = next_sale->>'id') IS DISTINCT FROM 135
    OR (SELECT "previousBalance" FROM public."Invoice" WHERE id = next_sale->>'id') IS DISTINCT FROM 0
    OR (SELECT "currentBalance" FROM public."Invoice" WHERE id = second_sale->>'id') IS DISTINCT FROM 135
    OR (SELECT balance FROM public."Customer" WHERE id = customer_id) IS DISTINCT FROM 135
    OR (SELECT phone FROM public."Customer" WHERE id = customer_id) IS DISTINCT FROM '2222'
    OR (SELECT count(*) FROM public."Transaction" WHERE type = 'SALE' AND "fromLocationId" = location_id) <> 2
    OR public.manage_order_draft(root_id, 'sale', sale->>'id', 'save', payload) IS DISTINCT FROM next_sale
  THEN RAISE EXCEPTION 'Replacement or retry inconsistent: %', next_sale; END IF;

  original := public.manage_order_draft(root_id, 'sale', next_sale->>'id', 'begin', NULL);
  result := public.manage_order_draft(root_id, 'sale', next_sale->>'id', 'discard', NULL);
  IF original ? 'error' OR result ? 'error' OR
    (SELECT balance FROM public."Customer" WHERE id = customer_id) IS DISTINCT FROM 30
    OR (SELECT quantity FROM public."Inventory" WHERE "productId" = first_product) IS DISTINCT FROM 9
    OR public.manage_order_draft(root_id, 'sale', next_sale->>'id', 'save', payload)->>'error' IS DISTINCT FROM 'draft_closed'
  THEN RAISE EXCEPTION 'Discard unexpectedly reposted an order: % %', original, result; END IF;

  INSERT INTO public."Refund" (id, "invoiceId", "totalAmount", "userId")
  VALUES ('edit-test-refund', second_sale->>'id', 10, root_id);
  result := public.manage_order_draft(root_id, 'sale', second_sale->>'id', 'begin', NULL);
  IF result->>'error' IS DISTINCT FROM 'has_refunds' THEN RAISE EXCEPTION 'Refunded sale was removed: %', result; END IF;

  receipt := public.record_supplier_stock_receipt(root_id, 'edit-test-receipt', 'SUPPLIER_SUPPLY',
    jsonb_build_object(
      'newSupplierName', 'Original Supplier', 'newSupplierPhone', '5555',
      'amount', 120, 'paid', 40, 'settlementMode', 'PARTIAL', 'eventDate', '2026-10-12T14:05:59Z',
      'stock', jsonb_build_object('locationId', location_id, 'items',
        jsonb_build_array(jsonb_build_object('productId', second_product, 'quantity', 3)))
    ));
  supplier_id := receipt->>'supplierId';
  IF supplier_id IS NULL THEN RAISE EXCEPTION 'Receipt failed: %', receipt; END IF;

  PERFORM public.record_supplier_ledger_entry(root_id, 'edit-test-later-receipt', 'SUPPLIER_SUPPLY',
    jsonb_build_object('supplierId', supplier_id, 'amount', 100, 'settlementMode', 'UNPAID'));
  PERFORM public.record_supplier_ledger_entry(root_id, 'edit-test-later-payment', 'SUPPLIER_PAYMENT',
    jsonb_build_object('supplierId', supplier_id, 'amount', 30));

  UPDATE public."Inventory" SET quantity = 2 WHERE "productId" = second_product;
  result := public.manage_order_draft(root_id, 'supplier', 'edit-test-receipt', 'begin', NULL);
  IF result->>'error' IS DISTINCT FROM 'insufficient_stock' OR
    (SELECT balance FROM public."Supplier" WHERE id = supplier_id) IS DISTINCT FROM 150
  THEN RAISE EXCEPTION 'Unsafe stock withdrawal did not roll back: %', result; END IF;
  UPDATE public."Inventory" SET quantity = 23 WHERE "productId" = second_product;

  purchase := public.manage_order_draft(root_id, 'supplier', 'edit-test-receipt', 'begin', NULL);
  IF purchase ? 'error'
    OR (SELECT balance FROM public."Supplier" WHERE id = supplier_id) IS DISTINCT FROM 70
    OR (SELECT quantity FROM public."Inventory" WHERE "productId" = second_product) IS DISTINCT FROM 20
    OR EXISTS (SELECT 1 FROM public."Transaction" WHERE id = receipt->>'transactionId')
  THEN RAISE EXCEPTION 'Receipt withdrawal was inconsistent: %', purchase; END IF;

  payload := jsonb_build_object(
    'name', 'Corrected Supplier', 'phone', '4444', 'address', 'New Address', 'amountPaid', 15,
    'totalAmount', 75.6, 'locationId', location_id, 'method', 'INSTAPAY',
    'items', jsonb_build_array(jsonb_build_object('productId', first_product, 'quantity', 2, 'unitPrice', 37.8))
  );
  saved := public.manage_order_draft(root_id, 'supplier', 'edit-test-receipt', 'save', payload);
  IF saved->>'id' IS NULL
    OR (SELECT timestamp FROM public."AuditLog" WHERE id = saved->>'id') IS DISTINCT FROM (purchase->'original'->>'date')::timestamp
    OR (SELECT balance FROM public."Supplier" WHERE id = supplier_id) IS DISTINCT FROM 130.60
    OR (SELECT quantity FROM public."Inventory" WHERE "productId" = first_product) IS DISTINCT FROM 11
    OR (SELECT quantity FROM public."Inventory" WHERE "productId" = second_product) IS DISTINCT FROM 20
    OR (SELECT reason::jsonb->>'supplierName' FROM public."AuditLog" WHERE id = saved->>'id') IS DISTINCT FROM 'Corrected Supplier'
    OR (SELECT date FROM public."Transaction" WHERE "supplierId" = supplier_id) IS DISTINCT FROM timestamp '2026-10-12 14:05:59'
    OR (SELECT (reason::jsonb->>'remainingBalance')::numeric FROM public."AuditLog" WHERE id = 'edit-test-later-payment') IS DISTINCT FROM 130.60
    OR public.manage_order_draft(root_id, 'supplier', 'edit-test-receipt', 'save', payload) IS DISTINCT FROM saved
  THEN RAISE EXCEPTION 'Replacement supplier receipt or ledger inconsistent: %', saved; END IF;

  purchase := public.manage_order_draft(root_id, 'supplier', saved->>'id', 'begin', NULL);
  IF (purchase->'original'->'items'->0->>'unitPrice')::numeric IS DISTINCT FROM 37.8 THEN
    RAISE EXCEPTION 'Price was not preserved: %', purchase;
  END IF;
  PERFORM public.manage_order_draft(root_id, 'supplier', saved->>'id', 'discard', NULL);

  PERFORM public.record_supplier_ledger_entry(root_id, 'edit-test-final-supplier-payment', 'SUPPLIER_PAYMENT',
    jsonb_build_object('supplierId', supplier_id, 'amount', 70));
  result := public.manage_order_draft(root_id, 'supplier', 'edit-test-later-receipt', 'begin', NULL);
  IF result->>'error' IS DISTINCT FROM 'supplier_already_paid' THEN
    RAISE EXCEPTION 'Withdrawal silently erased separate supplier payments: %', result;
  END IF;
END;
$$;

ROLLBACK;
