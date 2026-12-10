BEGIN;

CREATE OR REPLACE FUNCTION public.shift_supplier_order_balances(p_supplier text, p_date timestamp, p_delta numeric)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  entry record;
  balance_key text;
BEGIN
  IF p_delta = 0 THEN RETURN; END IF;
  IF (
    SELECT count(*) FROM public."AuditLog"
    WHERE action IN ('SUPPLIER_SUPPLY', 'SUPPLIER_PAYMENT') AND status AND timestamp = p_date
      AND public.read_order_audit_metadata(reason)->>'supplierId' = p_supplier
  ) > 1 THEN
    RAISE EXCEPTION 'ledger_order_ambiguous';
  END IF;

  -- Suppliers have no credit-balance model. Every affected checkpoint must still be valid.
  FOR entry IN
    SELECT id, action, public.read_order_audit_metadata(reason) AS metadata
    FROM public."AuditLog"
    WHERE action IN ('SUPPLIER_SUPPLY', 'SUPPLIER_PAYMENT') AND status AND timestamp > p_date
      AND public.read_order_audit_metadata(reason)->>'supplierId' = p_supplier
    ORDER BY timestamp, id
    FOR UPDATE NOWAIT
  LOOP
    balance_key := CASE entry.action WHEN 'SUPPLIER_SUPPLY' THEN 'newBalance' ELSE 'remainingBalance' END;
    IF jsonb_typeof(entry.metadata->'previousBalance') IS DISTINCT FROM 'number'
      OR jsonb_typeof(entry.metadata->balance_key) IS DISTINCT FROM 'number'
      OR (entry.metadata->>'previousBalance')::numeric + p_delta NOT BETWEEN 0 AND 1000000000000
      OR (entry.metadata->>balance_key)::numeric + p_delta NOT BETWEEN 0 AND 1000000000000
    THEN RAISE EXCEPTION 'supplier_history_conflict'; END IF;

    UPDATE public."AuditLog"
    SET reason = (entry.metadata || jsonb_build_object(
      'previousBalance', (entry.metadata->>'previousBalance')::numeric + p_delta,
      balance_key, (entry.metadata->>balance_key)::numeric + p_delta
    ))::text,
    details = CASE WHEN entry.action = 'SUPPLIER_PAYMENT' THEN format(
      'سداد دفعة لمورد: %s | المدفوع: %s | الرصيد: %s → %s', entry.metadata->>'supplierName', entry.metadata->>'amountPaid',
      (entry.metadata->>'previousBalance')::numeric + p_delta, (entry.metadata->>balance_key)::numeric + p_delta
    ) ELSE details END
    WHERE id = entry.id;
  END LOOP;
EXCEPTION WHEN lock_not_available OR deadlock_detected THEN
  RAISE EXCEPTION 'ledger_changed';
END;
$$;

-- Existing receipt correction maps ledger conflicts to the same response format as draft withdrawal.
DO $migration$
DECLARE
  definition text := pg_get_functiondef('public.correct_supplier_receipt(text,text,jsonb)'::regprocedure);
  old_handler constant text := 'WHEN lock_not_available OR deadlock_detected THEN RETURN jsonb_build_object(''error'', ''receipt_changed'');';
  new_handler constant text := 'WHEN raise_exception THEN RETURN jsonb_build_object(''error'', SQLERRM);';
BEGIN
  IF strpos(definition, new_handler) > 0 THEN RETURN; END IF;
  IF strpos(definition, old_handler) = 0 THEN RAISE EXCEPTION 'Unexpected supplier correction handler'; END IF;
  EXECUTE replace(definition, old_handler, new_handler || E'\n  ' || old_handler);
END;
$migration$;

-- The supplier row is already locked when a new ledger timestamp is chosen.
DO $migration$
DECLARE
  definition text := pg_get_functiondef('public.record_supplier_ledger_entry(text,text,text,jsonb)'::regprocedure);
  old_clock constant text := 'recorded_at := clock_timestamp() AT TIME ZONE ''UTC'';';
  new_clock constant text := $source$recorded_at := date_trunc('milliseconds', clock_timestamp() AT TIME ZONE 'UTC');
  IF supplier_id IS NOT NULL THEN
    SELECT greatest(recorded_at, max(timestamp) + interval '1 millisecond') INTO recorded_at
    FROM public."AuditLog"
    WHERE action IN ('SUPPLIER_SUPPLY', 'SUPPLIER_PAYMENT')
      AND public.read_order_audit_metadata(reason)->>'supplierId' = supplier_id;
  END IF;$source$;
  old_retry constant text := 'IF existing."userId" = p_actor_id AND existing.action = p_kind THEN';
  new_retry constant text := 'IF existing.status AND existing."userId" = p_actor_id AND existing.action = p_kind THEN';
BEGIN
  IF strpos(definition, new_clock) > 0 AND strpos(definition, new_retry) > 0 THEN RETURN; END IF;
  IF strpos(definition, old_clock) = 0 OR strpos(definition, old_retry) = 0 THEN
    RAISE EXCEPTION 'Unexpected supplier ledger definition';
  END IF;
  EXECUTE replace(replace(definition, old_clock, new_clock), old_retry, new_retry);
END;
$migration$;

CREATE FUNCTION public.manage_payment_correction(p_actor text, p_kind text, p_id text, p_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  entry public."AuditLog"%ROWTYPE;
  metadata jsonb;
  corrected jsonb;
  party_key text := CASE p_kind WHEN 'supplier' THEN 'supplierId' WHEN 'customer' THEN 'customerId' END;
  kind_name text := CASE p_kind WHEN 'supplier' THEN 'SUPPLIER_PAYMENT' WHEN 'customer' THEN 'CUSTOMER_PAYMENT' END;
  amount_key text := CASE p_kind WHEN 'supplier' THEN 'amountPaid' ELSE 'amount' END;
  permission text := CASE p_kind WHEN 'supplier' THEN 'movements' WHEN 'customer' THEN 'customers' END;
  party_id text;
  party_name text;
  balance numeric;
  old_amount numeric;
  new_amount numeric;
  previous_balance numeric;
  delta numeric;
  version text;
  operation text := p_payload->>'operation';
  method text;
  notes text;
  event_date text;
  advice_id text;
  later record;
  recorded_at timestamp := date_trunc('milliseconds', clock_timestamp() AT TIME ZONE 'UTC');
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public."User" AS actor WHERE actor.id = p_actor AND actor.role <> 'READ_ONLY' AND permission IS NOT NULL
      AND (actor.role = 'ROOT' OR COALESCE(permission = ANY(actor.permissions), false)
        OR (COALESCE(cardinality(actor.permissions), 0) = 0 AND (
          actor.role = 'ADMIN' OR (p_kind = 'customer' AND actor.role IN ('ACCOUNTANT', 'SALESPERSON')))))
  ) THEN RETURN jsonb_build_object('error', 'forbidden'); END IF;
  IF p_id IS NULL OR length(p_id) NOT BETWEEN 1 AND 150 THEN
    RETURN jsonb_build_object('error', 'payment_missing');
  END IF;
  IF p_payload IS NOT NULL AND (jsonb_typeof(p_payload) <> 'object'
    OR operation IS NULL OR operation NOT IN ('edit', 'cancel')
    OR COALESCE(p_payload->>'version', '') !~ '^[a-f0-9]{32}$'
    OR (operation = 'cancel' AND p_payload - ARRAY['operation', 'version'] <> '{}'::jsonb)
    OR (operation = 'edit' AND p_payload - ARRAY['operation', 'version', 'amount', 'method', 'date', 'notes'] <> '{}'::jsonb)
  ) THEN RETURN jsonb_build_object('error', 'invalid_payment'); END IF;

  SELECT * INTO entry FROM public."AuditLog" WHERE id = p_id AND action = kind_name;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'payment_missing'); END IF;
  metadata := public.read_order_audit_metadata(entry.reason);
  party_id := metadata->>party_key;

  IF p_kind = 'supplier' THEN
    SELECT name, "Supplier".balance INTO party_name, balance FROM public."Supplier" WHERE id = party_id FOR UPDATE;
  ELSE
    SELECT name, "Customer".balance INTO party_name, balance FROM public."Customer" WHERE id = party_id FOR UPDATE;
  END IF;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'payment_missing'); END IF;

  SELECT * INTO entry FROM public."AuditLog" WHERE id = p_id AND action = kind_name FOR UPDATE NOWAIT;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'payment_missing'); END IF;
  metadata := public.read_order_audit_metadata(entry.reason);
  IF metadata->>party_key IS DISTINCT FROM party_id
    OR jsonb_typeof(metadata->amount_key) IS DISTINCT FROM 'number'
    OR jsonb_typeof(metadata->'previousBalance') IS DISTINCT FROM 'number'
    OR jsonb_typeof(metadata->'remainingBalance') IS DISTINCT FROM 'number'
  THEN RETURN jsonb_build_object('error', 'payment_missing'); END IF;

  IF p_payload IS NOT NULL THEN
    advice_id := 'payment-correction:' || p_id || ':' || md5(p_payload::text);
    IF EXISTS (SELECT 1 FROM public."AuditLog" WHERE id = advice_id AND "userId" = p_actor) THEN
      RETURN jsonb_build_object('id', p_id, 'balance', balance);
    END IF;
  END IF;
  IF NOT entry.status THEN RETURN jsonb_build_object('error', 'payment_missing'); END IF;

  old_amount := (metadata->>amount_key)::numeric;
  previous_balance := (metadata->>'previousBalance')::numeric;
  IF old_amount <= 0 OR previous_balance < old_amount
    OR (metadata->>'remainingBalance')::numeric IS DISTINCT FROM previous_balance - old_amount
  THEN RETURN jsonb_build_object('error', 'payment_history_conflict'); END IF;
  version := md5(jsonb_build_array(entry.status, metadata, balance)::text);
  IF p_payload IS NULL THEN
    RETURN jsonb_build_object('id', p_id, 'version', version, 'amount', old_amount,
      'method', metadata->>'method', 'date', metadata->>'paymentDate', 'notes', COALESCE(metadata->>'notes', ''),
      'partyName', party_name, 'balance', balance);
  END IF;
  IF p_payload->>'version' IS DISTINCT FROM version THEN RETURN jsonb_build_object('error', 'payment_changed'); END IF;

  IF operation = 'edit' THEN
    method := p_payload->>'method';
    notes := COALESCE(p_payload->>'notes', '');
    event_date := NULLIF(p_payload->>'date', '');
    IF jsonb_typeof(p_payload->'amount') IS DISTINCT FROM 'number'
      OR method IS NULL OR method NOT IN ('CASH', 'INSTAPAY', 'TRANSFER', 'OTHER')
      OR length(notes) > 300
      OR (event_date IS NOT NULL AND (event_date !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
        OR to_char(event_date::date, 'YYYY-MM-DD') <> event_date))
    THEN RETURN jsonb_build_object('error', 'invalid_payment'); END IF;
    new_amount := round((p_payload->>'amount')::numeric, 2);
    IF new_amount NOT BETWEEN .01 AND 1000000000000 THEN RETURN jsonb_build_object('error', 'invalid_payment'); END IF;
    IF new_amount > previous_balance THEN RETURN jsonb_build_object('error', 'exceeds_balance'); END IF;
  ELSE
    new_amount := 0;
  END IF;

  delta := old_amount - new_amount;
  IF delta <> 0 THEN
    IF balance + delta NOT BETWEEN 0 AND 1000000000000 THEN
      RETURN jsonb_build_object('error', 'payment_history_conflict');
    END IF;

    IF p_kind = 'supplier' THEN
      PERFORM public.shift_supplier_order_balances(party_id, entry.timestamp, delta);
      UPDATE public."Supplier" SET balance = "Supplier".balance + delta, "updatedAt" = recorded_at WHERE id = party_id;
    ELSE
      -- Never infer the order of old ledger entries whose posting timestamps collide.
      IF EXISTS (SELECT 1 FROM public."Invoice" WHERE "customerId" = party_id AND date = entry.timestamp)
        OR EXISTS (SELECT 1 FROM public."AuditLog" AS payment
          WHERE payment.action = kind_name AND payment.status AND payment.timestamp = entry.timestamp AND payment.id <> p_id
          AND public.read_order_audit_metadata(payment.reason)->>'customerId' = party_id)
      THEN RAISE EXCEPTION 'ledger_order_ambiguous'; END IF;
      IF EXISTS (SELECT 1 FROM public."Invoice" WHERE "customerId" = party_id AND date > entry.timestamp
        AND ("currentBalance" + delta NOT BETWEEN 0 AND 1000000000000 OR "previousBalance" + delta NOT BETWEEN 0 AND 1000000000000))
      THEN RAISE EXCEPTION 'payment_history_conflict'; END IF;

      FOR later IN
        SELECT id, public.read_order_audit_metadata(reason) AS metadata
        FROM public."AuditLog"
        WHERE action = kind_name AND status AND timestamp > entry.timestamp
          AND public.read_order_audit_metadata(reason)->>'customerId' = party_id
        ORDER BY timestamp, id FOR UPDATE NOWAIT
      LOOP
        IF jsonb_typeof(later.metadata->'previousBalance') IS DISTINCT FROM 'number'
          OR jsonb_typeof(later.metadata->'remainingBalance') IS DISTINCT FROM 'number'
          OR (later.metadata->>'previousBalance')::numeric + delta NOT BETWEEN 0 AND 1000000000000
          OR (later.metadata->>'remainingBalance')::numeric + delta NOT BETWEEN 0 AND 1000000000000
        THEN RAISE EXCEPTION 'payment_history_conflict'; END IF;
        UPDATE public."AuditLog"
        SET reason = (later.metadata || jsonb_build_object(
          'previousBalance', (later.metadata->>'previousBalance')::numeric + delta,
          'remainingBalance', (later.metadata->>'remainingBalance')::numeric + delta
        ))::text,
        details = format('تسجيل دفعة من عميل: %s | الدفعة: %s | المديونية: %s → %s',
          later.metadata->>'customerName', later.metadata->>'amount',
          (later.metadata->>'previousBalance')::numeric + delta, (later.metadata->>'remainingBalance')::numeric + delta)
        WHERE id = later.id;
      END LOOP;
      PERFORM public.apply_sale_balance(party_id, entry.timestamp, delta);
    END IF;
  END IF;

  IF operation = 'cancel' THEN
    UPDATE public."AuditLog" SET status = false WHERE id = p_id;
  ELSE
    corrected := metadata || jsonb_build_object(amount_key, new_amount, 'remainingBalance', previous_balance - new_amount,
      'method', method, 'paymentDate', event_date, 'notes', notes, 'correctionVersion', advice_id);
    UPDATE public."AuditLog" SET reason = corrected::text, details = format(
      '%s: %s | الدفعة: %s | الرصيد: %s → %s',
      CASE p_kind WHEN 'supplier' THEN 'سداد دفعة لمورد' ELSE 'تسجيل دفعة من عميل' END,
      party_name, new_amount, previous_balance, previous_balance - new_amount)
    WHERE id = p_id;
  END IF;

  INSERT INTO public."AuditLog"(id, "userId", action, details, reason, timestamp)
  VALUES (advice_id, p_actor, CASE operation WHEN 'cancel' THEN 'PAYMENT_CANCELLED' ELSE 'PAYMENT_CORRECTED' END,
    format('%s | %s | %s → %s', CASE operation WHEN 'cancel' THEN 'إلغاء دفعة' ELSE 'تصحيح دفعة' END,
      party_name, old_amount, new_amount),
    jsonb_build_object('entryId', p_id, 'partyKind', p_kind, 'partyId', party_id, 'before', metadata,
      'after', corrected, 'balanceBefore', balance, 'balanceAfter', balance + delta)::text, recorded_at);
  RETURN jsonb_build_object('id', p_id, 'balance', balance + delta);
EXCEPTION
  WHEN raise_exception THEN RETURN jsonb_build_object('error', SQLERRM);
  WHEN lock_not_available OR deadlock_detected THEN RETURN jsonb_build_object('error', 'ledger_changed');
  WHEN invalid_datetime_format OR datetime_field_overflow OR numeric_value_out_of_range THEN
    RETURN jsonb_build_object('error', 'invalid_payment');
END;
$$;

REVOKE ALL ON FUNCTION public.manage_payment_correction(text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.manage_payment_correction(text, text, text, jsonb) TO service_role;
NOTIFY pgrst, 'reload schema';

COMMIT;
