BEGIN;

CREATE FUNCTION public.reset_business_data(p_actor_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
SET lock_timeout = '5s'
AS $$
DECLARE
  -- This allowlist is shared by the count and truncate statements.
  business_tables text[] := ARRAY[
    'AuditLog', 'Category', 'Customer', 'CustomerGroup', 'Expense', 'Inventory',
    'Invoice', 'InvoiceItem', 'Location', 'Product', 'Refund', 'RefundItem',
    'Supplier', 'Transaction', 'TransactionItem'
  ];
  tables_sql text;
  table_name text;
  row_count bigint;
  total_deleted bigint := 0;
  users_count bigint;
  executed_at timestamptz;
BEGIN
  LOCK TABLE public."User" IN SHARE MODE;
  IF NOT EXISTS (
    SELECT 1 FROM public."User" WHERE id = p_actor_id AND role::text IN ('ROOT', 'ADMIN')
  ) THEN
    RAISE EXCEPTION 'Reset requires an administrator' USING ERRCODE = '42501';
  END IF;

  -- Some installations retain the legacy customer payments table.
  IF to_regclass('public."CustomerPayment"') IS NOT NULL THEN
    business_tables := array_append(business_tables, 'CustomerPayment');
  END IF;

  SELECT string_agg(format('public.%I', name), ', ' ORDER BY name)
    INTO tables_sql FROM unnest(business_tables) AS name;
  EXECUTE 'LOCK TABLE ' || tables_sql || ' IN ACCESS EXCLUSIVE MODE';

  SELECT count(*) INTO users_count FROM public."User";
  FOREACH table_name IN ARRAY business_tables LOOP
    EXECUTE format('SELECT count(*) FROM public.%I', table_name) INTO row_count;
    total_deleted := total_deleted + row_count;
  END LOOP;

  -- RESTRICT aborts if a table outside the allowlist references a target.
  EXECUTE 'TRUNCATE TABLE ' || tables_sql || ' CONTINUE IDENTITY RESTRICT';

  executed_at := clock_timestamp();
  INSERT INTO public."AuditLog" (id, "userId", action, details, status, timestamp)
  VALUES (
    gen_random_uuid()::text, p_actor_id, 'SYSTEM_DATA_RESET',
    jsonb_build_object('totalDeleted', total_deleted, 'preservedUsersCount', users_count)::text,
    true, executed_at
  );

  RETURN jsonb_build_object(
    'totalDeleted', total_deleted, 'preservedUsersCount', users_count, 'executedAt', executed_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.reset_business_data(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reset_business_data(text) TO service_role;

COMMIT;
