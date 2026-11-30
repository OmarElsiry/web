-- ============================================================================
-- Migration 002: OmarElsiry/web Row-Level Security & Least-Privilege Policies
-- ============================================================================
-- Secures all 16 application tables in Supabase so anonymous traffic cannot
-- read or mutate POS, inventory, invoice, payroll, or customer data directly.
-- Also ensures `authenticated` and `service_role` have USAGE on schema `public`
-- so PostgREST / Supabase HTTPS adapter requests never fail with
-- "permission denied for schema public".
-- Uses `(SELECT auth.uid())` scalar subquery initPlan caching for performance.
-- ============================================================================

REVOKE ALL ON SCHEMA public FROM anon;
GRANT USAGE ON SCHEMA public TO authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'User', 'Category', 'Product', 'Location', 'Inventory',
    'Transaction', 'TransactionItem', 'Supplier',
    'Invoice', 'InvoiceItem', 'Customer', 'CustomerGroup',
    'Refund', 'RefundItem', 'AuditLog', 'Expense'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon;', tbl);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO authenticated, service_role;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS "authenticated_access_%s" ON public.%I;', lower(tbl), tbl);
    EXECUTE format(
      'CREATE POLICY "authenticated_access_%s" ON public.%I FOR ALL TO authenticated USING ((SELECT auth.uid()) IS NOT NULL) WITH CHECK ((SELECT auth.uid()) IS NOT NULL);',
      lower(tbl),
      tbl
    );
  END LOOP;
END $$;
