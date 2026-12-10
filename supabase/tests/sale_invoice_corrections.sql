BEGIN;

DO $$
DECLARE
  actor text := 'sale-correction-admin';
  customer_id text;
  invoice jsonb;
  second_invoice jsonb;
  walk_in jsonb;
  snapshot jsonb;
  request jsonb;
  result jsonb;
  first_line text;
  second_line text;
  stock_before jsonb;
  movements_before jsonb;
  items_before jsonb;
  refunds_before jsonb;
BEGIN
  INSERT INTO public."User" (id, username, password, role, "updatedAt") VALUES
    (actor, actor, 'fixture', 'ROOT', now()),
    ('sale-correction-reader', 'sale-correction-reader', 'fixture', 'READ_ONLY', now());
  INSERT INTO public."Location" (id, name, type) VALUES ('sale-correction-warehouse', 'Correction Warehouse', 'WAREHOUSE');
  INSERT INTO public."Category" (id, name) VALUES ('sale-correction-category', 'Correction Category');
  INSERT INTO public."Product" (id, name, sku, "categoryId", "costPrice", "baseSellingPrice") VALUES
    ('sale-correction-shirt', 'Shirt', 'SALE-CORRECTION-SHIRT', 'sale-correction-category', 25, 60);
  INSERT INTO public."Inventory" (id, "productId", "locationId", quantity) VALUES
    ('sale-correction-stock', 'sale-correction-shirt', 'sale-correction-warehouse', 20);

  invoice := public.create_sale_order(actor, '{
    "name":"Original Buyer", "phone":"01010000000", "method":"CREDIT", "amountPaid":25,
    "items":[{"productId":"sale-correction-shirt","quantity":3,"unitPrice":50},
             {"productId":"sale-correction-shirt","quantity":2,"unitPrice":30}]
  }');
  IF invoice ? 'error' THEN RAISE EXCEPTION 'Fixture sale failed: %', invoice; END IF;
  customer_id := invoice->>'customerId';
  SELECT id INTO first_line FROM public."InvoiceItem" WHERE "invoiceId" = invoice->>'id' AND quantity = 3;
  SELECT id INTO second_line FROM public."InvoiceItem" WHERE "invoiceId" = invoice->>'id' AND quantity = 2;

  -- An older invoice has a ten-pound recorded discount on the first line.
  UPDATE public."InvoiceItem" SET subtotal = subtotal - 10 WHERE id = first_line;
  UPDATE public."Invoice" SET "totalAmount" = 200, "currentBalance" = 175,
    "discountType" = 'FIXED', "discountValue" = 10 WHERE id = invoice->>'id';
  UPDATE public."Customer" SET balance = 175 WHERE id = customer_id;

  INSERT INTO public."Refund" (id, "invoiceId", "totalAmount", "userId") VALUES
    ('sale-correction-refund', invoice->>'id', 50, actor);
  INSERT INTO public."RefundItem" (id, "refundId", "productId", quantity, "unitPrice", condition) VALUES
    ('sale-correction-refund-line', 'sale-correction-refund', 'sale-correction-shirt', 1, 50, 'DEFECTIVE');

  PERFORM pg_sleep(0.003);
  result := public.post_customer_payment(actor, jsonb_build_object(
    'customerId', customer_id, 'previousBalance', 175, 'amount', 65, 'method', 'CASH'
  ));
  IF (result->>'remainingBalance')::numeric IS DISTINCT FROM 110 THEN
    RAISE EXCEPTION 'Payment fixture failed: %', result;
  END IF;
  PERFORM pg_sleep(0.003);
  second_invoice := public.create_sale_order(actor, jsonb_build_object(
    'customerId', customer_id, 'method', 'CREDIT', 'items', '[{"productId":"sale-correction-shirt","quantity":1,"unitPrice":60}]'::jsonb
  ));
  walk_in := public.create_sale_order(actor, '{"method":"CASH","items":[{"productId":"sale-correction-shirt","quantity":1,"unitPrice":45}]}');

  SELECT jsonb_agg(to_jsonb(stock) ORDER BY id) INTO stock_before FROM public."Inventory" AS stock;
  SELECT jsonb_agg(to_jsonb(movement) ORDER BY id) INTO movements_before FROM public."Transaction" AS movement;
  SELECT jsonb_agg(to_jsonb(item) ORDER BY id) INTO items_before FROM public."TransactionItem" AS item;
  SELECT jsonb_agg(to_jsonb(refund) ORDER BY id) INTO refunds_before FROM public."Refund" AS refund;

  IF public.correct_sale_invoice('sale-correction-reader', invoice->>'id', NULL)->>'error' IS DISTINCT FROM 'forbidden'
    OR has_function_privilege('authenticated', 'public.correct_sale_invoice(text,text,jsonb)', 'EXECUTE')
    OR NOT has_function_privilege('service_role', 'public.correct_sale_invoice(text,text,jsonb)', 'EXECUTE')
  THEN RAISE EXCEPTION 'Unexpected invoice correction permissions'; END IF;

  snapshot := public.correct_sale_invoice(actor, invoice->>'id', NULL);
  request := jsonb_build_object('version', snapshot->>'version', 'name', 'Corrected Buyer', 'phone', '01220000000',
    'prices', jsonb_build_array(jsonb_build_object('itemId', first_line, 'unitPrice', 55.25)));
  result := public.correct_sale_invoice(actor, invoice->>'id', jsonb_set(request, '{prices,0,quantity}', '4'));
  IF result->>'error' IS DISTINCT FROM 'invalid_order' THEN RAISE EXCEPTION 'Quantity tampering was accepted: %', result; END IF;

  result := public.correct_sale_invoice(actor, invoice->>'id', request);
  IF result->>'id' IS DISTINCT FROM invoice->>'id'
    OR (SELECT date FROM public."Invoice" WHERE id = invoice->>'id') IS DISTINCT FROM (invoice->>'date')::timestamp
    OR (SELECT "totalAmount" FROM public."Invoice" WHERE id = invoice->>'id') IS DISTINCT FROM 215.75
    OR (SELECT "discountValue" FROM public."Invoice" WHERE id = invoice->>'id') IS DISTINCT FROM 10
    OR (SELECT "amountPaid" FROM public."Invoice" WHERE id = invoice->>'id') IS DISTINCT FROM 25
    OR (SELECT subtotal FROM public."InvoiceItem" WHERE id = first_line) IS DISTINCT FROM 155.75
    OR (SELECT quantity FROM public."InvoiceItem" WHERE id = first_line) IS DISTINCT FROM 3
    OR (SELECT "unitPrice" FROM public."InvoiceItem" WHERE id = second_line) IS DISTINCT FROM 30
    OR (SELECT "customerPhone" FROM public."Invoice" WHERE id = invoice->>'id') IS DISTINCT FROM '01220000000'
    OR (SELECT name FROM public."Customer" WHERE id = customer_id) IS DISTINCT FROM 'Corrected Buyer'
    OR (SELECT balance FROM public."Customer" WHERE id = customer_id) IS DISTINCT FROM 185.75
    OR (SELECT "previousBalance" FROM public."Invoice" WHERE id = second_invoice->>'id') IS DISTINCT FROM 125.75
    OR (SELECT (reason::jsonb->>'remainingBalance')::numeric FROM public."AuditLog" WHERE action = 'CUSTOMER_PAYMENT') IS DISTINCT FROM 125.75
    OR (SELECT (reason::jsonb->>'amount')::numeric FROM public."AuditLog" WHERE action = 'CUSTOMER_PAYMENT') IS DISTINCT FROM 65
  THEN RAISE EXCEPTION 'Correction failed or affected recorded payments: %', result; END IF;

  IF public.correct_sale_invoice(actor, invoice->>'id', request)->>'error' IS DISTINCT FROM 'invoice_changed' THEN
    RAISE EXCEPTION 'A stale request should not apply its change twice';
  END IF;

  snapshot := public.correct_sale_invoice(actor, invoice->>'id', NULL);
  request := request || jsonb_build_object('version', snapshot->>'version', 'name', 'Must not be saved',
    'prices', jsonb_build_array(jsonb_build_object('itemId', first_line, 'unitPrice', 5),
      jsonb_build_object('itemId', second_line, 'unitPrice', 5)));
  result := public.correct_sale_invoice(actor, invoice->>'id', request);
  IF result->>'error' IS DISTINCT FROM 'invoice_refunds_exceed_total'
    OR (SELECT name FROM public."Customer" WHERE id = customer_id) IS DISTINCT FROM 'Corrected Buyer'
  THEN RAISE EXCEPTION 'Refund protection did not roll back the correction: %', result; END IF;

  UPDATE public."Customer" SET phone = '01330000000' WHERE id = customer_id;
  snapshot := public.correct_sale_invoice(actor, invoice->>'id', NULL);
  request := jsonb_build_object('version', snapshot->>'version', 'name', snapshot->>'name', 'phone', snapshot->>'phone',
    'prices', jsonb_build_array(jsonb_build_object('itemId', first_line, 'unitPrice', 50)));
  result := public.correct_sale_invoice(actor, invoice->>'id', request);
  IF result->>'id' IS DISTINCT FROM invoice->>'id'
    OR (SELECT phone FROM public."Customer" WHERE id = customer_id) IS DISTINCT FROM '01330000000'
    OR (SELECT balance FROM public."Customer" WHERE id = customer_id) IS DISTINCT FROM 170
  THEN RAISE EXCEPTION 'Price-only correction affected the newer phone or failed to lower the balance: %', result; END IF;

  snapshot := public.correct_sale_invoice(actor, walk_in->>'id', NULL);
  result := public.correct_sale_invoice(actor, walk_in->>'id', jsonb_build_object(
    'version', snapshot->>'version', 'name', 'Walk-in Name', 'phone', '01440000000',
    'prices', jsonb_build_array(jsonb_build_object('itemId', snapshot->'items'->0->>'id', 'unitPrice', 40))
  ));
  IF result->>'id' IS DISTINCT FROM walk_in->>'id'
    OR (SELECT "customerName" FROM public."Invoice" WHERE id = walk_in->>'id') IS DISTINCT FROM 'Walk-in Name'
    OR (SELECT "customerId" FROM public."Invoice" WHERE id = walk_in->>'id') IS NOT NULL
    OR (SELECT "amountPaid" FROM public."Invoice" WHERE id = walk_in->>'id') IS DISTINCT FROM 45
    OR (SELECT "currentBalance" FROM public."Invoice" WHERE id = walk_in->>'id') IS DISTINCT FROM -5
    OR (SELECT jsonb_agg(to_jsonb(stock) ORDER BY id) FROM public."Inventory" AS stock) IS DISTINCT FROM stock_before
    OR (SELECT jsonb_agg(to_jsonb(movement) ORDER BY id) FROM public."Transaction" AS movement) IS DISTINCT FROM movements_before
    OR (SELECT jsonb_agg(to_jsonb(item) ORDER BY id) FROM public."TransactionItem" AS item) IS DISTINCT FROM items_before
    OR (SELECT jsonb_agg(to_jsonb(refund) ORDER BY id) FROM public."Refund" AS refund) IS DISTINCT FROM refunds_before
    OR (SELECT "unitPrice" FROM public."RefundItem" WHERE id = 'sale-correction-refund-line') IS DISTINCT FROM 50
  THEN RAISE EXCEPTION 'Walk-in correction or stock/refund preservation failed: %', result; END IF;
END;
$$;

ROLLBACK;
