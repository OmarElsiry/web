BEGIN;
SET LOCAL lock_timeout = '5s';

-- PostgREST runs each mutation in its own transaction. Only the application's
-- service role may supply a verified actor from the server-side auth check.
-- Direct user sessions retain auth.uid() attribution in zone_internal.capture.
CREATE FUNCTION zone_internal.rest_write_context() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
DECLARE
  headers jsonb;
  operator_id text;
  source text;
BEGIN
  IF current_setting('role', true) IS DISTINCT FROM 'service_role' THEN RETURN NULL; END IF;
  headers := nullif(current_setting('request.headers', true), '')::jsonb;
  operator_id := nullif(headers->>'x-zone-actor', '');
  source := headers->>'x-zone-origin';
  IF source IN ('web', 'mobile') THEN
    PERFORM set_config('zone.origin', source, true);
  END IF;
  IF operator_id IS NOT NULL AND nullif(current_setting('zone.actor', true), '') IS NULL THEN
    IF NOT EXISTS (SELECT 1 FROM public."User" WHERE id=operator_id AND role <> 'READ_ONLY') THEN
      RAISE EXCEPTION 'Unknown write actor' USING ERRCODE='42501';
    END IF;
    PERFORM set_config('zone.actor', operator_id, true);
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION zone_internal.rest_write_context() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['Customer','Supplier','Expense','Product','Inventory','Invoice','InvoiceItem','Refund','RefundItem',
    'Transaction','TransactionItem','User','Category','AuditLog'] LOOP
    EXECUTE format('CREATE TRIGGER zone_write_context BEFORE INSERT OR UPDATE OR DELETE ON public.%I
      FOR EACH STATEMENT EXECUTE FUNCTION zone_internal.rest_write_context()',t);
  END LOOP;
END $$;

COMMIT;
