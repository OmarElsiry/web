-- Keep full settlement aligned with the balance confirmed in the app.
-- The existing function signature and older app payloads remain valid during rollout.
BEGIN;

CREATE OR REPLACE FUNCTION public.record_supplier_ledger_entry(
  p_actor_id text,
  p_entry_id text,
  p_kind text,
  p_payload jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  actor public."User"%ROWTYPE;
  supplier public."Supplier"%ROWTYPE;
  existing public."AuditLog"%ROWTYPE;
  existing_metadata jsonb;
  supplier_id text := NULLIF(p_payload->>'supplierId', '');
  supplier_name text := NULLIF(btrim(p_payload->>'newSupplierName'), '');
  amount numeric := round((p_payload->>'amount')::numeric, 2);
  expected_balance numeric := round((p_payload->>'expectedBalance')::numeric, 2);
  pay_full_balance boolean := COALESCE((p_payload->>'payFullBalance')::boolean, false);
  paid numeric;
  outstanding numeric;
  balance_before numeric;
  balance_after numeric;
  settlement text := p_payload->>'settlementMode';
  method text := COALESCE(p_payload->>'method', 'CASH');
  event_date text := p_payload->>'eventDate';
  notes text := COALESCE(p_payload->>'notes', '');
  items_summary text := COALESCE(p_payload->>'itemsSummary', '');
  product_id text := NULLIF(p_payload->>'productId', '');
  location_id text := NULLIF(p_payload->>'locationId', '');
  stock_quantity integer := (p_payload->>'quantity')::integer;
  transaction_id text;
  recorded_at timestamp;
  metadata jsonb;
  audit_details text;
BEGIN
  IF p_kind IS NULL OR p_kind NOT IN ('SUPPLIER_SUPPLY', 'SUPPLIER_PAYMENT')
    OR p_entry_id IS NULL
  THEN
    RETURN jsonb_build_object('error', 'invalid_entry');
  END IF;

  SELECT * INTO actor FROM public."User" WHERE id = p_actor_id;
  IF NOT FOUND OR NOT (
    actor.role = 'ROOT'
    OR COALESCE('movements' = ANY(actor.permissions), false)
    OR (COALESCE(cardinality(actor.permissions), 0) = 0 AND actor.role = 'ADMIN')
  ) THEN
    RETURN jsonb_build_object('error', 'forbidden');
  END IF;

  -- Serialize retries even when the request also creates a supplier.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_entry_id, 0));
  SELECT * INTO existing FROM public."AuditLog" WHERE id = p_entry_id;
  IF FOUND THEN
    IF existing."userId" = p_actor_id AND existing.action = p_kind THEN
      existing_metadata := existing.reason::jsonb;
      IF existing_metadata->>'requestFingerprint' = md5(p_payload::text) THEN
        RETURN existing_metadata;
      END IF;
      -- A settlement sent before the update can be retried with the amount now
      -- required by the app, provided that it matches the recorded payment.
      IF p_kind = 'SUPPLIER_PAYMENT' AND pay_full_balance
        AND expected_balance = (existing_metadata->>'amountPaid')::numeric
        AND existing_metadata->>'requestFingerprint' = md5((p_payload - 'expectedBalance')::text)
      THEN
        RETURN existing_metadata;
      END IF;
    END IF;
    RETURN jsonb_build_object('error', 'invalid_entry');
  END IF;

  IF supplier_id IS NOT NULL THEN
    SELECT * INTO supplier FROM public."Supplier" WHERE id = supplier_id FOR UPDATE;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('error', 'supplier_not_found');
    END IF;
    balance_before := greatest(round(supplier.balance, 2), 0);
  ELSIF p_kind = 'SUPPLIER_SUPPLY' AND supplier_name IS NOT NULL THEN
    balance_before := 0;
  ELSE
    RETURN jsonb_build_object('error', 'supplier_not_found');
  END IF;

  recorded_at := clock_timestamp() AT TIME ZONE 'UTC';

  IF p_kind = 'SUPPLIER_SUPPLY' THEN
    IF amount IS NULL OR amount <= 0 OR amount > 1000000000000
      OR settlement IS NULL OR settlement NOT IN ('FULL', 'PARTIAL', 'UNPAID')
    THEN
      RETURN jsonb_build_object('error', 'invalid_entry');
    END IF;

    paid := CASE settlement
      WHEN 'FULL' THEN amount
      WHEN 'PARTIAL' THEN round((p_payload->>'paid')::numeric, 2)
      ELSE 0
    END;
    IF paid IS NULL OR (settlement = 'PARTIAL' AND (paid <= 0 OR paid >= amount)) THEN
      RETURN jsonb_build_object('error', 'invalid_entry');
    END IF;

    IF num_nonnulls(product_id, location_id, stock_quantity) NOT IN (0, 3)
      OR stock_quantity <= 0
    THEN
      RETURN jsonb_build_object('error', 'invalid_entry');
    END IF;

    outstanding := amount - paid;
    balance_after := balance_before + outstanding;
    IF balance_after > 1000000000000 THEN
      RETURN jsonb_build_object('error', 'balance_limit');
    END IF;

    IF supplier_id IS NULL THEN
      INSERT INTO public."Supplier" (id, name, phone, balance, "createdAt", "updatedAt")
      VALUES (
        gen_random_uuid()::text, supplier_name, NULLIF(p_payload->>'newSupplierPhone', ''),
        0, recorded_at, recorded_at
      )
      RETURNING * INTO supplier;
      supplier_id := supplier.id;
    END IF;

    IF product_id IS NOT NULL THEN
      transaction_id := gen_random_uuid()::text;
      INSERT INTO public."Transaction"
        (id, type, "supplierId", "toLocationId", date, notes, "createdById")
      VALUES (
        transaction_id, 'IN', supplier_id, location_id,
        COALESCE(event_date::timestamptz AT TIME ZONE 'UTC', recorded_at),
        COALESCE(NULLIF(items_summary, ''), NULLIF(notes, ''), 'توريد بضاعة من ' || supplier.name),
        p_actor_id
      );

      INSERT INTO public."TransactionItem" (id, "transactionId", "productId", quantity)
      VALUES (gen_random_uuid()::text, transaction_id, product_id, stock_quantity);

      INSERT INTO public."Inventory" AS inventory (id, "productId", "locationId", quantity)
      VALUES (gen_random_uuid()::text, product_id, location_id, stock_quantity)
      ON CONFLICT ("productId", "locationId") DO UPDATE
      SET quantity = inventory.quantity + EXCLUDED.quantity;
    END IF;

    metadata := jsonb_build_object(
      'totalAmount', amount, 'amountPaid', paid, 'unpaidAmount', outstanding,
      'previousBalance', balance_before, 'newBalance', balance_after,
      'settlementMode', settlement, 'supplyDate', event_date,
      'itemsSummary', items_summary, 'transactionId', transaction_id
    );
    audit_details := format(
      'توريد بضاعة من مورد: %s | الإجمالي: %s | المدفوع: %s | المتبقي: %s',
      supplier.name, amount, paid, outstanding
    );
  ELSE
    IF pay_full_balance AND expected_balance IS NOT NULL AND expected_balance <> balance_before THEN
      RETURN jsonb_build_object('error', 'balance_changed', 'currentBalance', balance_before);
    END IF;
    IF balance_before <= 0 THEN
      RETURN jsonb_build_object('error', 'no_balance');
    END IF;

    paid := CASE WHEN pay_full_balance THEN balance_before ELSE amount END;
    IF paid IS NULL OR paid <= 0 THEN
      RETURN jsonb_build_object('error', 'invalid_entry');
    END IF;
    IF paid > balance_before THEN
      RETURN jsonb_build_object('error', 'exceeds_balance');
    END IF;

    balance_after := balance_before - paid;
    metadata := jsonb_build_object(
      'amountPaid', paid, 'previousBalance', balance_before,
      'remainingBalance', balance_after, 'paymentDate', event_date
    );
    audit_details := format(
      'سداد دفعة لمورد: %s | المدفوع: %s | الرصيد: %s → %s',
      supplier.name, paid, balance_before, balance_after
    );
  END IF;

  UPDATE public."Supplier"
  SET balance = balance_after, "updatedAt" = recorded_at
  WHERE id = supplier_id;

  metadata := metadata || jsonb_build_object(
    'kind', p_kind, 'entryId', p_entry_id, 'supplierId', supplier_id,
    'supplierName', supplier.name, 'method', method, 'notes', notes,
    'requestFingerprint', md5(p_payload::text)
  );
  INSERT INTO public."AuditLog" (id, "userId", action, details, reason, status, timestamp)
  VALUES (p_entry_id, p_actor_id, p_kind, audit_details, metadata::text, true, recorded_at);
  RETURN metadata;
END;
$$;

REVOKE ALL ON FUNCTION public.record_supplier_ledger_entry(text, text, text, jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_supplier_ledger_entry(text, text, text, jsonb)
  TO service_role;

COMMIT;
