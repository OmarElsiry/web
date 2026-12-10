BEGIN;

CREATE OR REPLACE FUNCTION public.apply_order_stock(p_location text, p_items jsonb, p_direction integer)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  line record;
BEGIN
  FOR line IN
    SELECT item->>'productId' AS product_id, sum((item->>'quantity')::integer)::integer AS quantity
    FROM jsonb_array_elements(p_items) AS items(item)
    GROUP BY 1 ORDER BY 1
  LOOP
    IF p_direction = 1 THEN
      INSERT INTO public."Inventory" AS inventory (id, "productId", "locationId", quantity)
      VALUES (gen_random_uuid()::text, line.product_id, p_location, line.quantity)
      ON CONFLICT ("productId", "locationId") DO UPDATE SET quantity = inventory.quantity + EXCLUDED.quantity;
    ELSE
      UPDATE public."Inventory" SET quantity = quantity - line.quantity
      WHERE "productId" = line.product_id AND "locationId" = p_location AND quantity >= line.quantity;
      IF NOT FOUND THEN
        RAISE EXCEPTION USING MESSAGE = 'insufficient_stock', ERRCODE = 'P0001';
      END IF;
    END IF;
  END LOOP;
END;
$$;

-- The customer row is locked before changing its balance and historical invoice totals.
CREATE OR REPLACE FUNCTION public.apply_sale_balance(p_customer text, p_date timestamp, p_delta numeric)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF p_customer IS NULL OR p_delta = 0 THEN RETURN; END IF;
  UPDATE public."Customer" SET balance = balance + p_delta, "updatedAt" = timezone('UTC', now())
  WHERE id = p_customer;
  UPDATE public."Invoice"
  SET "previousBalance" = "previousBalance" + p_delta, "currentBalance" = "currentBalance" + p_delta
  WHERE "customerId" = p_customer AND date > p_date;
END;
$$;

CREATE OR REPLACE FUNCTION public.read_order_audit_metadata(p_reason text)
RETURNS jsonb LANGUAGE plpgsql IMMUTABLE STRICT SET search_path = pg_catalog AS $$
BEGIN
  RETURN p_reason::jsonb;
EXCEPTION WHEN invalid_text_representation THEN
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.shift_supplier_order_balances(p_supplier text, p_date timestamp, p_delta numeric)
RETURNS void LANGUAGE sql SET search_path = pg_catalog AS $$
  WITH later_entries AS (
    SELECT id, action, public.read_order_audit_metadata(reason) AS metadata
    FROM public."AuditLog"
    WHERE action IN ('SUPPLIER_SUPPLY', 'SUPPLIER_PAYMENT') AND status AND timestamp > p_date
  )
  UPDATE public."AuditLog" AS entry
  SET reason = (metadata || jsonb_build_object(
    'previousBalance', (metadata->>'previousBalance')::numeric + p_delta,
    CASE WHEN later.action = 'SUPPLIER_SUPPLY' THEN 'newBalance' ELSE 'remainingBalance' END,
    (CASE WHEN later.action = 'SUPPLIER_SUPPLY' THEN metadata->>'newBalance' ELSE metadata->>'remainingBalance' END)::numeric + p_delta
  ))::text
  FROM later_entries AS later
  WHERE entry.id = later.id AND metadata->>'supplierId' = p_supplier AND p_delta <> 0
    AND jsonb_typeof(metadata->'previousBalance') = 'number'
    AND jsonb_typeof(CASE WHEN later.action = 'SUPPLIER_SUPPLY' THEN metadata->'newBalance' ELSE metadata->'remainingBalance' END) = 'number';
$$;

CREATE OR REPLACE FUNCTION public.post_sale_order(p_actor text, p_payload jsonb, p_original jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog AS $$
<<sale>>
DECLARE
  actor public."User"%ROWTYPE;
  customer public."Customer"%ROWTYPE;
  invoice public."Invoice"%ROWTYPE;
  customer_id text := COALESCE(p_original->>'customerId', p_payload->>'customerId');
  customer_name text := NULLIF(btrim(p_payload->>'name'), '');
  phone text := NULLIF(btrim(p_payload->>'phone'), '');
  address text := NULLIF(btrim(p_payload->>'address'), '');
  method text := p_payload->>'method';
  items jsonb := p_payload->'items';
  normalized_items jsonb;
  location_id text := p_original->>'locationId';
  sold_at timestamp := COALESCE((p_original->>'date')::timestamp, timezone('UTC', clock_timestamp()));
  moved_at timestamp := COALESCE((p_original->>'movementDate')::timestamp, sold_at);
  seller text := CASE WHEN p_original IS NULL THEN p_actor ELSE p_original->>'userId' END;
  movement_id text := gen_random_uuid()::text;
  total numeric;
  paid numeric := round((p_payload->>'amountPaid')::numeric, 2);
  previous_balance numeric;
  debt numeric;
BEGIN
  SELECT * INTO actor FROM public."User" WHERE id = p_actor;
  IF NOT FOUND OR actor.role = 'READ_ONLY' OR NOT (
    actor.role = 'ROOT'
    OR COALESCE((CASE WHEN p_original IS NULL THEN 'sales' ELSE 'invoices' END) = ANY(actor.permissions), false)
    OR (COALESCE(cardinality(actor.permissions), 0) = 0 AND (
      actor.role IN ('ADMIN', 'SALESPERSON') OR (actor.role = 'ACCOUNTANT' AND p_original IS NOT NULL)
    ))
  ) THEN RETURN jsonb_build_object('error', 'forbidden'); END IF;

  IF method IS NULL OR method NOT IN ('CASH', 'CREDIT', 'INSTAPAY')
    OR jsonb_typeof(items) IS DISTINCT FROM 'array'
  THEN RETURN jsonb_build_object('error', 'invalid_order'); END IF;
  IF jsonb_array_length(items) NOT BETWEEN 1 AND 500 THEN
    RETURN jsonb_build_object('error', 'invalid_order');
  END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(items) AS lines(item)
    LEFT JOIN public."Product" AS product ON product.id = item->>'productId'
    WHERE product.id IS NULL
       OR COALESCE((item->>'quantity')::numeric, 0) NOT BETWEEN 1 AND 2147483647
       OR (item->>'quantity')::numeric <> trunc((item->>'quantity')::numeric)
       OR COALESCE((item->>'unitPrice')::numeric, CASE WHEN p_original IS NULL THEN product."baseSellingPrice" END, -1)
          NOT BETWEEN 0 AND 1000000000000
  ) THEN RETURN jsonb_build_object('error', 'invalid_order'); END IF;

  SELECT jsonb_agg(jsonb_build_object(
    'productId', product.id, 'quantity', line.quantity, 'unitPrice', line.price,
    'subtotal', round(line.price * line.quantity, 2)
  ) ORDER BY ord), sum(round(line.price * line.quantity, 2))
  INTO normalized_items, total
  FROM jsonb_array_elements(items) WITH ORDINALITY AS lines(item, ord)
  JOIN public."Product" AS product ON product.id = item->>'productId'
  CROSS JOIN LATERAL (
    SELECT (item->>'quantity')::integer AS quantity,
      COALESCE((item->>'unitPrice')::numeric, product."baseSellingPrice") AS price
  ) AS line;

  paid := COALESCE(paid, CASE WHEN method = 'CREDIT' THEN 0 ELSE total END);
  IF NOT (total BETWEEN 0 AND 1000000000000 AND paid BETWEEN 0 AND 1000000000000) THEN
    RETURN jsonb_build_object('error', 'invalid_order');
  END IF;
  IF customer_id IS NOT NULL THEN
    SELECT * INTO customer FROM public."Customer" WHERE id = customer_id FOR UPDATE;
    IF NOT FOUND THEN RETURN jsonb_build_object('error', 'contact_missing'); END IF;
    IF p_original IS NOT NULL THEN
      IF customer_name IS NULL THEN RETURN jsonb_build_object('error', 'name_required'); END IF;
      UPDATE public."Customer" AS profile
      SET name = CASE WHEN customer_name IS DISTINCT FROM p_original->>'name' THEN customer_name ELSE profile.name END,
        phone = CASE WHEN sale.phone IS DISTINCT FROM p_original->>'phone' THEN sale.phone ELSE profile.phone END,
        address = CASE WHEN sale.address IS DISTINCT FROM p_original->>'address' THEN sale.address ELSE profile.address END,
        "updatedAt" = timezone('UTC', now())
      WHERE id = customer_id;
    END IF;
  ELSIF customer_name IS NOT NULL THEN
    -- Serialize concurrent checkouts creating the same customer, including blank phones.
    PERFORM pg_advisory_xact_lock(hashtextextended(jsonb_build_array(customer_name, phone)::text, 0));
    SELECT * INTO customer FROM public."Customer" AS c
    WHERE c.name = customer_name AND c.phone IS NOT DISTINCT FROM sale.phone
    ORDER BY c.id LIMIT 1 FOR UPDATE;
    IF NOT FOUND THEN
      INSERT INTO public."Customer" (id, name, phone, address, "updatedAt")
      VALUES (gen_random_uuid()::text, customer_name, phone, address, timezone('UTC', now()))
      RETURNING * INTO customer;
    END IF;
    customer_id := customer.id;
  END IF;

  debt := total - paid;
  IF p_original IS NOT NULL AND customer_id IS NULL AND debt <> 0 THEN
    RAISE EXCEPTION USING MESSAGE = 'name_required', ERRCODE = 'P0001';
  END IF;

  previous_balance := COALESCE(customer.balance, 0);
  IF p_original IS NOT NULL AND customer_id IS NOT NULL THEN
    -- Work backwards from the locked live balance, preserving payments made after this sale.
    SELECT previous_balance - COALESCE(sum("totalAmount" - "amountPaid"), 0)
    INTO previous_balance FROM public."Invoice" WHERE "customerId" = customer_id AND date > sold_at;

    SELECT previous_balance + COALESCE(sum((metadata->>'amount')::numeric), 0)
    INTO previous_balance
    FROM public."AuditLog" AS payment
    CROSS JOIN LATERAL (SELECT public.read_order_audit_metadata(payment.reason) AS metadata) AS parsed
    WHERE payment.action = 'CUSTOMER_PAYMENT' AND payment.status AND payment.timestamp > sold_at
      AND metadata->>'customerId' = customer_id AND jsonb_typeof(metadata->'amount') = 'number';
  END IF;

  IF location_id IS NULL THEN
    SELECT id INTO location_id FROM public."Location" ORDER BY name, id LIMIT 1;
    IF NOT FOUND THEN RAISE EXCEPTION USING MESSAGE = 'insufficient_stock', ERRCODE = 'P0001'; END IF;
  END IF;
  PERFORM public.apply_order_stock(location_id, normalized_items, -1);
  PERFORM public.apply_sale_balance(customer_id, sold_at, debt);

  INSERT INTO public."Invoice" (
    id, date, "totalAmount", "paymentMethod", "customerName", "customerPhone", "customerAddress",
    "customerId", "previousBalance", "amountPaid", "currentBalance", "userId", "discountType", "discountValue"
  ) VALUES (
    gen_random_uuid()::text, sold_at, total, method::public."PaymentMethod", customer_name, phone, address,
    customer_id, previous_balance, paid, previous_balance + debt, seller,
    p_original->>'discountType', COALESCE((p_original->>'discountValue')::numeric, 0)
  ) RETURNING * INTO invoice;

  INSERT INTO public."Transaction" (id, type, date, "fromLocationId", "createdById", notes)
  VALUES (movement_id, 'SALE', moved_at, location_id, seller, 'Invoice #' || invoice.id);
  INSERT INTO public."TransactionItem" (id, "transactionId", "productId", quantity)
  SELECT gen_random_uuid()::text, movement_id, item->>'productId', (item->>'quantity')::integer
  FROM jsonb_array_elements(normalized_items) AS lines(item);
  INSERT INTO public."InvoiceItem" (id, "invoiceId", "productId", quantity, "unitPrice", subtotal)
  SELECT gen_random_uuid()::text, invoice.id, item->>'productId', (item->>'quantity')::integer,
         (item->>'unitPrice')::numeric, (item->>'subtotal')::numeric
  FROM jsonb_array_elements(normalized_items) AS lines(item);

  INSERT INTO public."AuditLog" (id, "userId", action, details)
  VALUES (gen_random_uuid()::text, p_actor, 'SALE', format('Processed sale #%s. Total: %s', invoice.id, total));
  RETURN to_jsonb(invoice) || jsonb_build_object('items', normalized_items);
EXCEPTION
  WHEN raise_exception THEN RETURN jsonb_build_object('error', SQLERRM);
  WHEN unique_violation THEN RETURN jsonb_build_object('error', 'contact_exists');
  WHEN foreign_key_violation OR numeric_value_out_of_range OR invalid_text_representation THEN
    RETURN jsonb_build_object('error', 'invalid_order');
END;
$$;

CREATE OR REPLACE FUNCTION public.withdraw_sale_order(p_id text)
RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  invoice public."Invoice"%ROWTYPE;
  movement public."Transaction"%ROWTYPE;
  items jsonb;
BEGIN
  -- Prevent a new refund from referencing the invoice while it is being withdrawn.
  SELECT * INTO invoice FROM public."Invoice" WHERE id = p_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'order_missing'); END IF;
  PERFORM 1 FROM public."Customer" WHERE id = invoice."customerId" FOR UPDATE;
  SELECT * INTO invoice FROM public."Invoice" WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'order_missing'); END IF;
  IF EXISTS (SELECT 1 FROM public."Refund" WHERE "invoiceId" = p_id) THEN
    RETURN jsonb_build_object('error', 'has_refunds');
  END IF;

  SELECT COALESCE(jsonb_agg(to_jsonb(line) ORDER BY line.id), '[]'::jsonb) INTO items
  FROM public."InvoiceItem" AS line WHERE line."invoiceId" = p_id;
  SELECT * INTO movement FROM public."Transaction"
  WHERE type = 'SALE' AND notes = 'Invoice #' || p_id FOR UPDATE;

  IF NOT FOUND THEN
    -- Older sales stored no invoice link. Only associate an unambiguous original movement.
    SELECT t.* INTO movement FROM public."Transaction" AS t
    WHERE t.id = (
      SELECT CASE WHEN count(*) = 1 THEN min(tx.id) END
      FROM public."Transaction" AS tx
      WHERE tx.type = 'SALE' AND tx.notes IS NULL
        AND tx."createdById" IS NOT DISTINCT FROM invoice."userId"
        AND tx.date BETWEEN invoice.date - interval '2 minutes' AND invoice.date + interval '2 minutes'
        AND (
          tx.date = invoice.date OR (
            NOT EXISTS (
              SELECT 1 FROM public."Invoice" AS other
              WHERE other.id <> p_id AND other."userId" IS NOT DISTINCT FROM invoice."userId"
                AND other.date BETWEEN least(tx.date, invoice.date) AND greatest(tx.date, invoice.date)
            )
            AND (
              SELECT jsonb_object_agg(product_id, quantity) FROM (
                SELECT line."productId" AS product_id, sum(line.quantity) AS quantity
                FROM public."TransactionItem" AS line WHERE line."transactionId" = tx.id GROUP BY 1
              ) AS moved
            ) = (
              SELECT jsonb_object_agg(product_id, quantity) FROM (
                SELECT item->>'productId' AS product_id, sum((item->>'quantity')::integer) AS quantity
                FROM jsonb_array_elements(items) AS lines(item) GROUP BY 1
              ) AS invoiced
            )
          )
        )
    ) FOR UPDATE;
  END IF;
  IF movement."fromLocationId" IS NULL THEN
    RETURN jsonb_build_object('error', 'sale_movement_missing');
  END IF;

  PERFORM public.apply_order_stock(movement."fromLocationId", items, 1);
  PERFORM public.apply_sale_balance(invoice."customerId", invoice.date, invoice."amountPaid" - invoice."totalAmount");
  DELETE FROM public."TransactionItem" WHERE "transactionId" = movement.id;
  DELETE FROM public."Transaction" WHERE id = movement.id;
  DELETE FROM public."InvoiceItem" WHERE "invoiceId" = p_id;
  DELETE FROM public."Invoice" WHERE id = p_id;

  RETURN to_jsonb(invoice) || jsonb_build_object(
    'items', items, 'locationId', movement."fromLocationId", 'movementDate', movement.date,
    'name', invoice."customerName", 'phone', invoice."customerPhone", 'address', invoice."customerAddress",
    'method', invoice."paymentMethod"
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.withdraw_supplier_order(p_id text)
RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  entry public."AuditLog"%ROWTYPE;
  supplier public."Supplier"%ROWTYPE;
  movement public."Transaction"%ROWTYPE;
  original jsonb;
  items jsonb := '[]'::jsonb;
  supplier_id text;
  debt numeric;
BEGIN
  SELECT * INTO entry FROM public."AuditLog" WHERE id = p_id AND action = 'SUPPLIER_SUPPLY' AND status FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'order_missing'); END IF;
  original := entry.reason::jsonb;
  supplier_id := original->>'supplierId';
  SELECT * INTO supplier FROM public."Supplier" WHERE id = supplier_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'contact_missing'); END IF;

  debt := (original->>'totalAmount')::numeric - (original->>'amountPaid')::numeric;
  IF debt IS NULL OR debt < 0 THEN RETURN jsonb_build_object('error', 'invalid_order'); END IF;
  IF supplier.balance < debt THEN RETURN jsonb_build_object('error', 'supplier_already_paid'); END IF;

  IF original->>'transactionId' IS NOT NULL THEN
    SELECT * INTO movement FROM public."Transaction"
    WHERE id = original->>'transactionId' AND type = 'IN' AND "supplierId" = supplier_id FOR UPDATE;
    IF NOT FOUND OR movement."toLocationId" IS NULL THEN
      RETURN jsonb_build_object('error', 'receipt_movement_missing');
    END IF;
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'productId', line."productId", 'quantity', line.quantity,
      'unitPrice', COALESCE(prices.price, NULL)
    ) ORDER BY line.id), '[]'::jsonb) INTO items
    FROM public."TransactionItem" AS line
    LEFT JOIN LATERAL (
      SELECT price FROM jsonb_to_recordset(COALESCE(original->'linePrices', '[]'::jsonb))
        AS saved("productId" text, price numeric) WHERE saved."productId" = line."productId" LIMIT 1
    ) AS prices ON true
    WHERE line."transactionId" = movement.id;

    PERFORM public.apply_order_stock(movement."toLocationId", items, -1);
    DELETE FROM public."TransactionItem" WHERE "transactionId" = movement.id;
    DELETE FROM public."Transaction" WHERE id = movement.id;
  END IF;

  UPDATE public."Supplier" SET balance = balance - debt, "updatedAt" = timezone('UTC', now())
  WHERE id = supplier_id;
  PERFORM public.shift_supplier_order_balances(supplier_id, entry.timestamp, -debt);
  DELETE FROM public."AuditLog" WHERE id = p_id;

  RETURN original || jsonb_build_object(
    'name', supplier.name, 'phone', supplier.phone, 'address', supplier.address,
    'date', entry.timestamp, 'recordedById', entry."userId", 'locationId', movement."toLocationId",
    'movementDate', movement.date, 'items', items
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.post_supplier_order(p_actor text, p_id text, p_payload jsonb, p_original jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  supplier_id text := p_original->>'supplierId';
  supplier_name text := NULLIF(btrim(p_payload->>'name'), '');
  items jsonb := p_payload->'items';
  location_id text := NULLIF(p_payload->>'locationId', '');
  total numeric := round((p_payload->>'totalAmount')::numeric, 2);
  paid numeric := round((p_payload->>'amountPaid')::numeric, 2);
  recorded_at timestamp := (p_original->>'date')::timestamp;
  previous_balance numeric;
  movement_date timestamp := COALESCE((p_original->>'movementDate')::timestamp,
    (p_original->>'supplyDate')::timestamptz AT TIME ZONE 'UTC', recorded_at);
  result jsonb;
BEGIN
  IF supplier_name IS NULL THEN RETURN jsonb_build_object('error', 'name_required'); END IF;
  IF total IS NULL OR paid IS NULL OR total NOT BETWEEN 0.01 AND 1000000000000 OR paid NOT BETWEEN 0 AND total
    OR p_payload->>'method' IS NULL OR p_payload->>'method' NOT IN ('CASH', 'INSTAPAY', 'TRANSFER', 'OTHER')
    OR jsonb_typeof(items) IS DISTINCT FROM 'array'
  THEN RETURN jsonb_build_object('error', 'invalid_order'); END IF;

  IF jsonb_array_length(items) > 50 OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(items) AS lines(item)
    LEFT JOIN public."Product" AS product ON product.id = item->>'productId'
    WHERE product.id IS NULL
       OR COALESCE((item->>'quantity')::numeric, 0) NOT BETWEEN 1 AND 2147483647
       OR (item->>'quantity')::numeric <> trunc((item->>'quantity')::numeric)
       OR COALESCE((item->>'unitPrice')::numeric, 0) NOT BETWEEN 0 AND 1000000000000
  ) OR (SELECT count(DISTINCT item->>'productId') FROM jsonb_array_elements(items) AS lines(item)) <> jsonb_array_length(items)
  THEN RETURN jsonb_build_object('error', 'invalid_order'); END IF;

  IF jsonb_array_length(items) > 0 AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(items) AS lines(item) WHERE item->>'unitPrice' IS NULL) THEN
    IF total IS DISTINCT FROM (
      SELECT sum(round((item->>'unitPrice')::numeric * (item->>'quantity')::integer, 2))
      FROM jsonb_array_elements(items) AS lines(item)
    ) THEN RETURN jsonb_build_object('error', 'invalid_order'); END IF;
  END IF;

  SELECT balance INTO previous_balance FROM public."Supplier" WHERE id = supplier_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'contact_missing'); END IF;

  SELECT COALESCE((
    SELECT (metadata->>'previousBalance')::numeric
    FROM public."AuditLog" AS entry
    CROSS JOIN LATERAL (SELECT public.read_order_audit_metadata(entry.reason) AS metadata) AS parsed
    WHERE entry.action IN ('SUPPLIER_SUPPLY', 'SUPPLIER_PAYMENT') AND entry.status AND entry.timestamp > recorded_at
      AND metadata->>'supplierId' = supplier_id AND jsonb_typeof(metadata->'previousBalance') = 'number'
    ORDER BY entry.timestamp, entry.id LIMIT 1
  ), previous_balance) INTO previous_balance;
  -- Apply the existing ledger and warehouse constraints on the replacement.
  result := jsonb_build_object(
    'supplierId', supplier_id, 'amount', total, 'paid', paid,
    'settlementMode', CASE WHEN paid = total THEN 'FULL' WHEN paid = 0 THEN 'UNPAID' ELSE 'PARTIAL' END,
    'method', p_payload->>'method', 'eventDate', p_original->>'supplyDate',
    'itemsSummary', COALESCE(p_payload->>'itemsSummary', ''), 'notes', COALESCE(p_payload->>'notes', '')
  );

  IF jsonb_array_length(items) > 0 THEN
    result := public.record_supplier_stock_receipt(p_actor, p_id, 'SUPPLIER_SUPPLY',
      result || jsonb_build_object('stock', jsonb_build_object('locationId', location_id, 'items', items)));
  ELSE
    result := public.record_supplier_ledger_entry(p_actor, p_id, 'SUPPLIER_SUPPLY', result);
  END IF;
  IF result ? 'error' THEN RETURN result; END IF;

  UPDATE public."Supplier" AS profile
  SET name = CASE WHEN supplier_name IS DISTINCT FROM p_original->>'name' THEN supplier_name ELSE profile.name END,
    phone = CASE WHEN NULLIF(btrim(p_payload->>'phone'), '') IS DISTINCT FROM p_original->>'phone'
      THEN NULLIF(btrim(p_payload->>'phone'), '') ELSE profile.phone END,
    address = CASE WHEN NULLIF(btrim(p_payload->>'address'), '') IS DISTINCT FROM p_original->>'address'
      THEN NULLIF(btrim(p_payload->>'address'), '') ELSE profile.address END
  WHERE id = supplier_id RETURNING profile.name INTO supplier_name;
  UPDATE public."Transaction" SET date = movement_date, "createdById" = p_original->>'recordedById'
  WHERE id = result->>'transactionId';
  UPDATE public."AuditLog" SET timestamp = recorded_at WHERE id = p_id;
  PERFORM public.shift_supplier_order_balances(supplier_id, recorded_at, total - paid);

  result := result || jsonb_build_object('supplierName', supplier_name,
    'previousBalance', previous_balance, 'newBalance', previous_balance + total - paid, 'linePrices', (
    SELECT COALESCE(jsonb_agg(jsonb_build_object('productId', item->>'productId', 'price', item->'unitPrice')), '[]'::jsonb)
    FROM jsonb_array_elements(items) AS lines(item)
  ));
  UPDATE public."AuditLog" SET "userId" = p_original->>'recordedById',
    details = format('توريد بضاعة من مورد: %s | الإجمالي: %s | المدفوع: %s | المتبقي: %s',
      supplier_name, total, paid, total - paid), reason = result::text
  WHERE id = p_id;
  RETURN jsonb_build_object('id', p_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.manage_order_draft(p_actor text, p_kind text, p_id text, p_operation text, p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  actor public."User"%ROWTYPE;
  draft public."AuditLog"%ROWTYPE;
  draft_id text := 'order-draft:' || p_kind || ':' || p_id;
  needed_permission text := CASE p_kind WHEN 'sale' THEN 'invoices' WHEN 'supplier' THEN 'movements' END;
  original jsonb;
  result jsonb;
BEGIN
  SELECT * INTO actor FROM public."User" WHERE id = p_actor;
  IF NOT FOUND OR actor.role = 'READ_ONLY' OR needed_permission IS NULL OR NOT (
    actor.role = 'ROOT' OR COALESCE(needed_permission = ANY(actor.permissions), false)
    OR (COALESCE(cardinality(actor.permissions), 0) = 0 AND (
      actor.role = 'ADMIN' OR (p_kind = 'sale' AND actor.role IN ('ACCOUNTANT', 'SALESPERSON'))
    ))
  ) THEN RETURN jsonb_build_object('error', 'forbidden'); END IF;

  IF p_id IS NULL OR p_id = '' THEN RETURN jsonb_build_object('error', 'order_missing'); END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(draft_id, 0));
  SELECT * INTO draft FROM public."AuditLog" WHERE id = draft_id FOR UPDATE;

  IF p_operation = 'begin' AND NOT FOUND THEN
    original := CASE p_kind WHEN 'sale' THEN public.withdraw_sale_order(p_id) ELSE public.withdraw_supplier_order(p_id) END;
    IF original ? 'error' THEN RETURN original; END IF;
    INSERT INTO public."AuditLog" (id, "userId", action, details, reason)
    VALUES (draft_id, p_actor, 'ORDER_EDIT_DRAFT', format('Opened %s order %s for editing', p_kind, p_id), original::text);
    RETURN jsonb_build_object('original', original);
  END IF;

  IF draft.id IS NULL THEN RETURN jsonb_build_object('error', 'order_missing'); END IF;
  original := draft.reason::jsonb;

  IF p_operation = 'discard' AND draft.action = 'ORDER_EDIT_DISCARDED' THEN
    RETURN jsonb_build_object('id', p_id);
  ELSIF p_operation = 'save' AND draft.action = 'ORDER_EDIT_SAVED'
    AND original->>'savedBy' = p_actor AND original->>'fingerprint' = md5(p_payload::text)
  THEN
    RETURN jsonb_build_object('id', original->>'replacement');
  ELSIF draft.action <> 'ORDER_EDIT_DRAFT' THEN
    RETURN jsonb_build_object('error', 'draft_closed');
  END IF;

  IF p_operation IN ('read', 'begin') THEN
    RETURN jsonb_build_object('original', original);
  ELSIF p_operation = 'discard' THEN
    UPDATE public."AuditLog" SET action = 'ORDER_EDIT_DISCARDED', "userId" = p_actor,
      details = format('Cancelled %s order %s', p_kind, p_id) WHERE id = draft_id;
    RETURN jsonb_build_object('id', p_id);
  ELSIF p_operation = 'save' THEN
    result := CASE p_kind
      WHEN 'sale' THEN public.post_sale_order(p_actor, p_payload, original)
      ELSE public.post_supplier_order(p_actor, gen_random_uuid()::text, p_payload, original)
    END;
    IF result ? 'error' THEN RETURN result; END IF;
    UPDATE public."AuditLog" SET action = 'ORDER_EDIT_SAVED', "userId" = p_actor,
      details = format('Replaced %s order %s with %s', p_kind, p_id, result->>'id'),
      reason = (original || jsonb_build_object(
        'replacement', result->>'id', 'savedBy', p_actor, 'fingerprint', md5(p_payload::text)
      ))::text
    WHERE id = draft_id;
    RETURN jsonb_build_object('id', result->>'id');
  END IF;
  RETURN jsonb_build_object('error', 'invalid_order');
EXCEPTION
  WHEN raise_exception THEN RETURN jsonb_build_object('error', SQLERRM);
  WHEN foreign_key_violation OR numeric_value_out_of_range OR invalid_text_representation THEN
    RETURN jsonb_build_object('error', 'invalid_order');
END;
$$;

REVOKE ALL ON FUNCTION
  public.apply_order_stock(text, jsonb, integer),
  public.apply_sale_balance(text, timestamp, numeric),
  public.read_order_audit_metadata(text),
  public.shift_supplier_order_balances(text, timestamp, numeric),
  public.post_sale_order(text, jsonb, jsonb),
  public.withdraw_sale_order(text),
  public.withdraw_supplier_order(text),
  public.post_supplier_order(text, text, jsonb, jsonb),
  public.manage_order_draft(text, text, text, text, jsonb)
FROM PUBLIC, anon, authenticated;

-- Only this checkout wrapper can post a fresh sale directly over HTTPS.
CREATE OR REPLACE FUNCTION public.create_sale_order(p_actor text, p_payload jsonb)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog
AS $$ SELECT public.post_sale_order(p_actor, p_payload); $$;

-- Compare the quoted balance under the same row lock used by invoice edits.
CREATE OR REPLACE FUNCTION public.post_customer_payment(p_actor text, p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  customer public."Customer"%ROWTYPE;
  paid numeric := round((p_payload->>'amount')::numeric, 2);
  before_payment numeric := (p_payload->>'previousBalance')::numeric;
  remaining numeric;
  method text := p_payload->>'method';
  notes text := left(COALESCE(p_payload->>'notes', ''), 300);
  metadata jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public."User" WHERE id = p_actor AND role <> 'READ_ONLY') THEN
    RETURN jsonb_build_object('error', 'forbidden');
  END IF;
  SELECT * INTO customer FROM public."Customer" WHERE id = p_payload->>'customerId' FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'contact_missing'); END IF;
  IF round(customer.balance, 2) IS DISTINCT FROM before_payment THEN
    RETURN jsonb_build_object('error', 'balance_changed');
  END IF;
  IF before_payment IS NULL OR paid IS NULL OR paid <= 0 OR paid > before_payment
    OR method IS NULL OR method NOT IN ('CASH', 'INSTAPAY', 'TRANSFER', 'OTHER')
  THEN RETURN jsonb_build_object('error', 'invalid_order'); END IF;

  remaining := before_payment - paid;
  UPDATE public."Customer" SET balance = remaining, "updatedAt" = timezone('UTC', now()) WHERE id = customer.id;
  metadata := jsonb_build_object(
    'kind', 'CUSTOMER_PAYMENT', 'customerId', customer.id, 'customerName', customer.name,
    'amount', paid, 'previousBalance', before_payment, 'remainingBalance', remaining, 'method', method, 'notes', notes
  );
  INSERT INTO public."AuditLog" (id, "userId", action, details, reason, timestamp)
  VALUES (gen_random_uuid()::text, p_actor, 'CUSTOMER_PAYMENT',
    format('تسجيل دفعة من عميل: %s | الدفعة: %s | المديونية: %s → %s | %s%s',
      customer.name, paid, before_payment, remaining, method, CASE WHEN notes = '' THEN '' ELSE ' | ملاحظة: ' || notes END),
    metadata::text, timezone('UTC', clock_timestamp()));
  RETURN metadata || jsonb_build_object('amountPaid', paid, 'isFullSettlement', remaining = 0);
END;
$$;

ALTER FUNCTION public.manage_order_draft(text, text, text, text, jsonb) SECURITY DEFINER;
REVOKE ALL ON FUNCTION public.create_sale_order(text, jsonb), public.post_customer_payment(text, jsonb)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_sale_order(text, jsonb), public.post_customer_payment(text, jsonb),
  public.manage_order_draft(text, text, text, text, jsonb) TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
