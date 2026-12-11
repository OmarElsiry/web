BEGIN;

SET LOCAL lock_timeout = '5s';

DO $migration$
DECLARE
  definition text := pg_get_functiondef('public.post_sale_order(text,jsonb,jsonb)'::regprocedure);
  old_guard constant text := $old$  IF p_original IS NOT NULL AND customer_id IS NULL AND debt <> 0 THEN
    RAISE EXCEPTION USING MESSAGE = 'name_required', ERRCODE = 'P0001';
  END IF;$old$;
  new_guard constant text := $new$  IF customer_id IS NULL AND (method = 'CREDIT' OR debt <> 0) THEN
    RAISE EXCEPTION USING MESSAGE = 'walk_in_requires_full_payment', ERRCODE = 'P0001';
  END IF;$new$;
BEGIN
  IF strpos(definition, new_guard) > 0 THEN
    RETURN;
  END IF;
  IF (length(definition) - length(replace(definition, old_guard, ''))) <> length(old_guard) THEN
    RAISE EXCEPTION 'Unexpected walk-in payment guard in post_sale_order';
  END IF;

  EXECUTE replace(definition, old_guard, new_guard);
END;
$migration$;

DO $migration$
DECLARE
  definition text := pg_get_functiondef('public.correct_sale_invoice(text,text,jsonb)'::regprocedure);
  validation constant text := '  new_total := invoice."totalAmount" + difference;';
  guard constant text := $guard$
  IF linked_customer IS NULL AND difference > 0 AND new_total > invoice."amountPaid" THEN
    RETURN jsonb_build_object('error', 'walk_in_requires_full_payment');
  END IF;$guard$;
BEGIN
  IF strpos(definition, guard) > 0 THEN
    RETURN;
  END IF;
  IF (length(definition) - length(replace(definition, validation, ''))) <> length(validation) THEN
    RAISE EXCEPTION 'Unexpected total validation in correct_sale_invoice';
  END IF;

  EXECUTE replace(definition, validation, validation || guard);
END;
$migration$;

NOTIFY pgrst, 'reload schema';

COMMIT;
