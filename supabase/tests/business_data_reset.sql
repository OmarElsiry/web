-- Run only on a disposable database initialized with the Prisma schema and migration 006.
BEGIN;

CREATE SCHEMA auth;
CREATE TABLE auth.users (id text PRIMARY KEY, email text NOT NULL);
INSERT INTO auth.users VALUES ('reset-admin', 'admin@example.invalid'), ('reset-staff', 'staff@example.invalid');

INSERT INTO public."User" (id, username, password, role, permissions, "updatedAt") VALUES
  ('reset-admin', 'admin@example.invalid', 'test-only', 'ADMIN', ARRAY['users'], now()),
  ('reset-staff', 'staff@example.invalid', 'test-only', 'SALESPERSON', ARRAY['sales'], now());
CREATE TEMP TABLE profiles_before AS SELECT * FROM public."User";
CREATE TEMP TABLE auth_before AS SELECT * FROM auth.users;

INSERT INTO public."Customer" (id, name, "parentId", "updatedAt") VALUES
  ('reset-parent', 'Parent', NULL, now()), ('reset-child', 'Child', 'reset-parent', now());
INSERT INTO public."Supplier" (id, name, balance, "updatedAt") VALUES ('reset-vendor', 'Vendor', 400, now());
INSERT INTO public."AuditLog" (id, "userId", action) VALUES ('reset-history', 'reset-admin', 'SUPPLIER_PAYMENT');

DO $$
BEGIN
  IF has_function_privilege('anon', 'public.reset_business_data(text)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.reset_business_data(text)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.reset_business_data(text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Unexpected execute grants';
  END IF;
  BEGIN
    PERFORM public.reset_business_data('reset-staff');
    RAISE EXCEPTION 'Non-admin was allowed to reset data';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  IF (SELECT count(*) FROM public."Supplier") <> 1 THEN
    RAISE EXCEPTION 'Unauthorized call changed business data';
  END IF;
END $$;

-- Any protected or unrecognized table with an inbound foreign key blocks the reset.
CREATE TABLE auth.memberships (id text REFERENCES public."Supplier"(id));
INSERT INTO auth.memberships VALUES ('reset-vendor');
DO $$
BEGIN
  BEGIN
    PERFORM public.reset_business_data('reset-admin');
    RAISE EXCEPTION 'Reset should fail with an external foreign key';
  EXCEPTION WHEN feature_not_supported THEN NULL;
  END;
  IF (SELECT count(*) FROM public."Customer") <> 2
     OR (SELECT count(*) FROM public."AuditLog") <> 1
     OR (SELECT count(*) FROM auth.memberships) <> 1 THEN
    RAISE EXCEPTION 'Failed reset modified records';
  END IF;
END $$;
DROP TABLE auth.memberships;

CREATE TABLE public."CustomerPayment" (
  id text PRIMARY KEY,
  "customerId" text REFERENCES public."Customer"(id),
  "userId" text REFERENCES public."User"(id)
);
INSERT INTO public."CustomerPayment" VALUES ('legacy-payment', 'reset-parent', 'reset-admin');

-- A failure after TRUNCATE must roll back even the tables already cleared.
ALTER TABLE public."AuditLog" ADD CONSTRAINT reject_reset_entry CHECK (action <> 'SYSTEM_DATA_RESET');
DO $$
BEGIN
  BEGIN
    PERFORM public.reset_business_data('reset-admin');
    RAISE EXCEPTION 'Reset should fail when it cannot record the audit entry';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
  IF (SELECT count(*) FROM public."Supplier") <> 1
     OR (SELECT count(*) FROM public."Customer") <> 2
     OR (SELECT count(*) FROM public."AuditLog") <> 1 THEN
    RAISE EXCEPTION 'Audit failure did not roll back the reset';
  END IF;
END $$;
ALTER TABLE public."AuditLog" DROP CONSTRAINT reject_reset_entry;

DO $$
DECLARE result jsonb;
BEGIN
  result := public.reset_business_data('reset-admin');
  IF (result->>'totalDeleted')::int <> 5 OR (result->>'preservedUsersCount')::int <> 2 THEN
    RAISE EXCEPTION 'Unexpected reset summary: %', result;
  END IF;
  IF EXISTS (TABLE public."Supplier") OR EXISTS (TABLE public."Customer")
     OR EXISTS (TABLE public."CustomerPayment")
     OR (SELECT array_agg(action) FROM public."AuditLog") IS DISTINCT FROM ARRAY['SYSTEM_DATA_RESET'] THEN
    RAISE EXCEPTION 'Operational records remained after reset';
  END IF;
  IF EXISTS (TABLE profiles_before EXCEPT TABLE public."User")
     OR EXISTS (TABLE public."User" EXCEPT TABLE profiles_before)
     OR EXISTS (TABLE auth_before EXCEPT TABLE auth.users)
     OR EXISTS (TABLE auth.users EXCEPT TABLE auth_before) THEN
    RAISE EXCEPTION 'Reset modified staff profiles or auth users';
  END IF;
END $$;

ROLLBACK;
