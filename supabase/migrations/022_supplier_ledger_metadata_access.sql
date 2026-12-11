BEGIN;

-- The stock receipt RPC runs as service_role. Its trigger needs to read the
-- private audit metadata while keeping the helper private to the database.
ALTER FUNCTION public.protect_supplier_receipt_with_returns() SECURITY DEFINER;
REVOKE ALL ON FUNCTION public.protect_supplier_receipt_with_returns()
  FROM PUBLIC, anon, authenticated;

-- Existing supplier entries are scanned by the ledger RPC to order payments
-- and receipts consistently. Only the backend role calls that RPC.
GRANT EXECUTE ON FUNCTION public.read_order_audit_metadata(text) TO service_role;

COMMIT;
