BEGIN;

CREATE OR REPLACE FUNCTION public.correct_sale_invoice(p_actor text, p_invoice_id text, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  invoice public."Invoice"%ROWTYPE;
  customer public."Customer"%ROWTYPE;
  linked_customer text;
  items jsonb;
  snapshot jsonb;
  current_version text;
  price_changes jsonb;
  new_name text := NULLIF(btrim(p_payload->>'name'), '');
  new_phone text := NULLIF(btrim(p_payload->>'phone'), '');
  name_changed boolean;
  phone_changed boolean;
  line record;
  line_updates jsonb := '[]'::jsonb;
  next_subtotal numeric;
  difference numeric := 0;
  new_total numeric;
  refunded numeric;
  changed_at timestamp := timezone('UTC', clock_timestamp());
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public."User" AS actor WHERE id = p_actor AND actor.role <> 'READ_ONLY' AND (
      actor.role = 'ROOT'
      OR COALESCE('invoices' = ANY(actor.permissions), false)
      OR (COALESCE(cardinality(actor.permissions), 0) = 0 AND actor.role IN ('ADMIN', 'ACCOUNTANT', 'SALESPERSON'))
    )
  ) THEN RETURN jsonb_build_object('error', 'forbidden'); END IF;

  SELECT * INTO invoice FROM public."Invoice" WHERE id = p_invoice_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'order_missing'); END IF;
  linked_customer := invoice."customerId";

  -- Use the same lock order as withdrawal and posting, so payments and invoice edits serialize.
  IF p_payload IS NULL THEN
    SELECT * INTO customer FROM public."Customer" WHERE id = linked_customer;
  ELSE
    SELECT * INTO customer FROM public."Customer" WHERE id = linked_customer FOR UPDATE;
    SELECT * INTO invoice FROM public."Invoice" WHERE id = p_invoice_id FOR UPDATE;
    IF NOT FOUND THEN RETURN jsonb_build_object('error', 'order_missing'); END IF;
    IF invoice."customerId" IS DISTINCT FROM linked_customer THEN
      RETURN jsonb_build_object('error', 'invoice_changed');
    END IF;
  END IF;
  IF linked_customer IS NOT NULL AND customer.id IS NULL THEN
    RETURN jsonb_build_object('error', 'contact_missing');
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', item.id, 'name', product.name, 'sku', product.sku, 'quantity', item.quantity,
    'unitPrice', item."unitPrice", 'subtotal', item.subtotal
  ) ORDER BY item.id), '[]'::jsonb)
  INTO items
  FROM public."InvoiceItem" AS item
  JOIN public."Product" AS product ON product.id = item."productId"
  WHERE item."invoiceId" = p_invoice_id;

  SELECT COALESCE(sum("totalAmount"), 0) INTO refunded
  FROM public."Refund" WHERE "invoiceId" = p_invoice_id;

  snapshot := jsonb_build_object(
    'name', COALESCE(invoice."customerName", customer.name),
    'phone', COALESCE(invoice."customerPhone", customer.phone),
    'totalAmount', invoice."totalAmount", 'amountPaid', invoice."amountPaid", 'items', items,
    'linkedCustomer', linked_customer IS NOT NULL
  );
  current_version := md5((snapshot || jsonb_build_object(
    'invoiceId', p_invoice_id, 'profileName', customer.name, 'profilePhone', customer.phone, 'refunded', refunded
  ))::text);
  IF p_payload IS NULL THEN
    RETURN snapshot || jsonb_build_object(
      'version', current_version, 'date', to_char(invoice.date, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
    );
  END IF;

  IF p_payload->>'version' IS DISTINCT FROM current_version THEN
    RETURN jsonb_build_object('error', 'invoice_changed');
  END IF;
  price_changes := p_payload->'prices';
  IF jsonb_typeof(p_payload) IS DISTINCT FROM 'object'
    OR p_payload - ARRAY['version', 'name', 'phone', 'prices'] <> '{}'::jsonb
    OR jsonb_typeof(p_payload->'name') IS DISTINCT FROM 'string'
    OR jsonb_typeof(p_payload->'phone') IS DISTINCT FROM 'string'
    OR char_length(new_name) > 200 OR char_length(new_phone) > 60
    OR jsonb_typeof(price_changes) IS DISTINCT FROM 'array'
  THEN RETURN jsonb_build_object('error', 'invalid_order'); END IF;

  IF jsonb_array_length(price_changes) > 500 OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(price_changes) AS prices(change)
    WHERE jsonb_typeof(change) IS DISTINCT FROM 'object'
      OR change - ARRAY['itemId', 'unitPrice'] <> '{}'::jsonb
      OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(items) AS lines(item) WHERE item->>'id' = change->>'itemId')
      OR jsonb_typeof(change->'unitPrice') IS DISTINCT FROM 'number'
      OR (change->>'unitPrice')::numeric NOT BETWEEN 0 AND 1000000000000
  ) OR (SELECT count(DISTINCT change->>'itemId') FROM jsonb_array_elements(price_changes) AS prices(change))
       <> jsonb_array_length(price_changes)
  THEN RETURN jsonb_build_object('error', 'invalid_order'); END IF;

  name_changed := new_name IS DISTINCT FROM NULLIF(btrim(snapshot->>'name'), '');
  phone_changed := new_phone IS DISTINCT FROM NULLIF(btrim(snapshot->>'phone'), '');
  IF name_changed AND linked_customer IS NOT NULL AND new_name IS NULL THEN
    RETURN jsonb_build_object('error', 'name_required');
  END IF;

  FOR line IN
    SELECT item.id, item.quantity, item."unitPrice" AS old_price, item.subtotal,
      (change->>'unitPrice')::numeric AS new_price
    FROM public."InvoiceItem" AS item
    JOIN jsonb_array_elements(price_changes) AS prices(change) ON change->>'itemId' = item.id
    WHERE item."invoiceId" = p_invoice_id AND item."unitPrice" <> (change->>'unitPrice')::numeric
  LOOP
    -- Apply only the price difference to the recorded subtotal to preserve existing discounts.
    next_subtotal := round(line.subtotal + line.quantity * (line.new_price - line.old_price), 2);
    IF next_subtotal < 0 THEN RETURN jsonb_build_object('error', 'invalid_order'); END IF;
    difference := difference + next_subtotal - line.subtotal;
    line_updates := line_updates || jsonb_build_array(
      jsonb_build_object('id', line.id, 'unitPrice', line.new_price, 'subtotal', next_subtotal)
    );
  END LOOP;

  IF jsonb_array_length(line_updates) = 0 AND NOT name_changed AND NOT phone_changed THEN
    RETURN jsonb_build_object('id', p_invoice_id);
  END IF;

  new_total := invoice."totalAmount" + difference;
  IF difference <> 0 AND new_total NOT BETWEEN 0 AND 1000000000000 THEN
    RETURN jsonb_build_object('error', 'invalid_order');
  END IF;
  IF difference < 0 AND new_total < refunded THEN
    RETURN jsonb_build_object('error', 'invoice_refunds_exceed_total');
  END IF;

  IF linked_customer IS NOT NULL AND (name_changed OR phone_changed) THEN
    UPDATE public."Customer"
    SET name = CASE WHEN name_changed THEN new_name ELSE name END,
      phone = CASE WHEN phone_changed THEN new_phone ELSE phone END,
      "updatedAt" = changed_at
    WHERE id = linked_customer;
  END IF;

  UPDATE public."InvoiceItem" AS item SET "unitPrice" = corrected."unitPrice", subtotal = corrected.subtotal
  FROM jsonb_to_recordset(line_updates) AS corrected(id text, "unitPrice" numeric, subtotal numeric)
  WHERE item.id = corrected.id AND item."invoiceId" = p_invoice_id;

  UPDATE public."Invoice" SET
    "customerName" = CASE WHEN name_changed THEN new_name ELSE "customerName" END,
    "customerPhone" = CASE WHEN phone_changed THEN new_phone ELSE "customerPhone" END,
    "totalAmount" = new_total, "currentBalance" = "currentBalance" + difference
  WHERE id = p_invoice_id;

  IF linked_customer IS NOT NULL AND difference <> 0 THEN
    PERFORM public.apply_sale_balance(linked_customer, invoice.date, difference);
    WITH later_payments AS (
      SELECT id, public.read_order_audit_metadata(reason) AS metadata
      FROM public."AuditLog"
      WHERE action = 'CUSTOMER_PAYMENT' AND status AND timestamp > invoice.date
    )
    UPDATE public."AuditLog" AS payment
    SET reason = (metadata || jsonb_build_object(
      'previousBalance', (metadata->>'previousBalance')::numeric + difference,
      'remainingBalance', (metadata->>'remainingBalance')::numeric + difference
    ))::text
    FROM later_payments AS later
    WHERE payment.id = later.id AND metadata->>'customerId' = linked_customer
      AND jsonb_typeof(metadata->'previousBalance') = 'number'
      AND jsonb_typeof(metadata->'remainingBalance') = 'number';
  END IF;

  INSERT INTO public."AuditLog" (id, "userId", action, details, reason, timestamp)
  VALUES (gen_random_uuid()::text, p_actor, 'SALE_INVOICE_CORRECTED',
    format('تصحيح بيانات فاتورة بيع %s | الإجمالي: %s → %s', p_invoice_id, invoice."totalAmount", new_total),
    jsonb_build_object('invoiceId', p_invoice_id, 'previousTotal', invoice."totalAmount", 'newTotal', new_total,
      'unitPricesChanged', jsonb_array_length(line_updates) > 0)::text, changed_at);

  RETURN jsonb_build_object('id', p_invoice_id);
EXCEPTION
  WHEN unique_violation THEN RETURN jsonb_build_object('error', 'contact_exists');
  WHEN numeric_value_out_of_range OR invalid_text_representation THEN RETURN jsonb_build_object('error', 'invalid_order');
END;
$$;

REVOKE ALL ON FUNCTION public.correct_sale_invoice(text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.correct_sale_invoice(text, text, jsonb) TO service_role;

NOTIFY pgrst, 'reload schema';

COMMIT;
