-- Run on a disposable database with migrations 004 and 005 applied.
-- The transaction rolls back all test rows.
BEGIN;

DO $$
DECLARE
  actor_id text := gen_random_uuid()::text;
  supplier_id text := gen_random_uuid()::text;
  legacy_receipt_id text := gen_random_uuid()::text;
  legacy_reason text;
  confirmation_id text := gen_random_uuid()::text;
  old_app_payment_id text := gen_random_uuid()::text;
  base_payload jsonb;
  confirmed_payload jsonb;
  recorded_payment jsonb;
  response jsonb;
BEGIN
  INSERT INTO public."User" (id, username, password, role, permissions, "createdAt", "updatedAt")
  VALUES (actor_id, 'supplier-test-' || actor_id, 'fixture-only', 'ROOT', '{}', now(), now());
  INSERT INTO public."Supplier" (id, name, balance, "createdAt", "updatedAt")
  VALUES (supplier_id, 'Supplier payment fixture', 500, now(), now());

  legacy_reason := jsonb_build_object(
    'kind', 'SUPPLIER_SUPPLY', 'entryId', legacy_receipt_id, 'supplierId', supplier_id,
    'supplierName', 'Supplier payment fixture', 'totalAmount', 1000, 'amountPaid', 500,
    'unpaidAmount', 500, 'previousBalance', 0, 'newBalance', 500,
    'settlementMode', 'PARTIAL', 'supplyDate', NULL
  )::text;
  INSERT INTO public."AuditLog" (id, "userId", action, reason, status, timestamp)
  VALUES (legacy_receipt_id, actor_id, 'SUPPLIER_SUPPLY', legacy_reason, true, now());

  base_payload := jsonb_build_object('supplierId', supplier_id, 'amount', NULL, 'payFullBalance', true);
  PERFORM public.record_supplier_ledger_entry(
    actor_id, gen_random_uuid()::text, 'SUPPLIER_SUPPLY',
    jsonb_build_object('supplierId', supplier_id, 'amount', 200, 'settlementMode', 'UNPAID')
  );
  response := public.record_supplier_ledger_entry(
    actor_id, gen_random_uuid()::text, 'SUPPLIER_PAYMENT',
    base_payload || '{"expectedBalance": 500}'
  );
  IF response->>'error' IS DISTINCT FROM 'balance_changed'
    OR (response->>'currentBalance')::numeric IS DISTINCT FROM 700
  THEN
    RAISE EXCEPTION 'A new receipt must invalidate the earlier confirmation, got %', response;
  END IF;

  PERFORM public.record_supplier_ledger_entry(
    actor_id, gen_random_uuid()::text, 'SUPPLIER_PAYMENT',
    jsonb_build_object('supplierId', supplier_id, 'amount', 100)
  );
  response := public.record_supplier_ledger_entry(
    actor_id, gen_random_uuid()::text, 'SUPPLIER_PAYMENT',
    base_payload || '{"expectedBalance": 700}'
  );
  IF response->>'error' IS DISTINCT FROM 'balance_changed'
    OR (response->>'currentBalance')::numeric IS DISTINCT FROM 600
  THEN
    RAISE EXCEPTION 'An intervening payment must invalidate the earlier confirmation, got %', response;
  END IF;

  confirmed_payload := base_payload || '{"expectedBalance": 600}';
  recorded_payment := public.record_supplier_ledger_entry(
    actor_id, confirmation_id, 'SUPPLIER_PAYMENT', confirmed_payload
  );
  IF (recorded_payment->>'amountPaid')::numeric IS DISTINCT FROM 600
    OR (recorded_payment->>'remainingBalance')::numeric IS DISTINCT FROM 0
  THEN
    RAISE EXCEPTION 'The refreshed confirmation must settle the full 600 balance, got %', recorded_payment;
  END IF;
  response := public.record_supplier_ledger_entry(actor_id, confirmation_id, 'SUPPLIER_PAYMENT', confirmed_payload);
  IF response IS DISTINCT FROM recorded_payment THEN
    RAISE EXCEPTION 'Retrying after the balance reached zero must return the first write, got %', response;
  END IF;

  PERFORM public.record_supplier_ledger_entry(
    actor_id, gen_random_uuid()::text, 'SUPPLIER_SUPPLY',
    jsonb_build_object('supplierId', supplier_id, 'amount', 550, 'settlementMode', 'UNPAID')
  );
  recorded_payment := public.record_supplier_ledger_entry(actor_id, old_app_payment_id, 'SUPPLIER_PAYMENT', base_payload);
  IF (recorded_payment->>'amountPaid')::numeric IS DISTINCT FROM 550 THEN
    RAISE EXCEPTION 'Older deployed apps must still be able to settle balances, got %', recorded_payment;
  END IF;
  response := public.record_supplier_ledger_entry(
    actor_id, old_app_payment_id, 'SUPPLIER_PAYMENT', base_payload || '{"expectedBalance": 550}'
  );
  IF response IS DISTINCT FROM recorded_payment THEN
    RAISE EXCEPTION 'An older successful request must remain idempotent across the update, got %', response;
  END IF;

  response := public.record_supplier_ledger_entry(
    actor_id, old_app_payment_id, 'SUPPLIER_PAYMENT', base_payload || '{"expectedBalance": 551}'
  );
  IF response->>'error' IS DISTINCT FROM 'invalid_entry' THEN
    RAISE EXCEPTION 'The same old request ID must reject a different confirmed amount, got %', response;
  END IF;

  response := public.record_supplier_ledger_entry(
    actor_id, gen_random_uuid()::text, 'SUPPLIER_PAYMENT', base_payload || '{"expectedBalance": 550}'
  );
  IF response->>'error' IS DISTINCT FROM 'balance_changed'
    OR (response->>'currentBalance')::numeric IS DISTINCT FROM 0
  THEN
    RAISE EXCEPTION 'A concurrent full payment must return the zero outstanding balance, got %', response;
  END IF;

  IF (SELECT count(*) FROM public."AuditLog" WHERE "userId" = actor_id) <> 6 THEN
    RAISE EXCEPTION 'Rejected or duplicate payments must not create audit entries';
  END IF;
  IF (SELECT reason FROM public."AuditLog" WHERE id = legacy_receipt_id) IS DISTINCT FROM legacy_reason THEN
    RAISE EXCEPTION 'Previous receipt history must remain intact';
  END IF;
END;
$$;

ROLLBACK;
