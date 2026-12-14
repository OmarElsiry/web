BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE INDEX "AuditLog_customer_payment_account_time_idx"
ON public."AuditLog" ((public.read_order_audit_metadata(reason)->>'customerId'), timestamp DESC)
WHERE action = 'CUSTOMER_PAYMENT' AND status;

-- Called while holding the customer row. Use the persisted millisecond precision
-- and ensure that even same-millisecond checkouts and payments sort in commit order.
CREATE FUNCTION public.next_customer_ledger_time(p_customer text)
RETURNS timestamp LANGUAGE sql VOLATILE SET search_path = pg_catalog AS $$
  SELECT greatest(
    date_trunc('milliseconds', timezone('UTC', clock_timestamp())),
    (SELECT max(date) + interval '1 millisecond' FROM public."Invoice" WHERE "customerId" = p_customer),
    (SELECT max(timestamp) + interval '1 millisecond' FROM public."AuditLog"
      WHERE action = 'CUSTOMER_PAYMENT' AND status
        AND public.read_order_audit_metadata(reason)->>'customerId' = p_customer)
  );
$$;

REVOKE ALL ON FUNCTION public.next_customer_ledger_time(text) FROM PUBLIC, anon, authenticated;

-- Preserve checkout corrections and idempotency. Both operations already hold
-- the customer's row lock. Reposted drafts retain their historical dates.
DO $migration$
DECLARE
  sale text := pg_get_functiondef('public.post_sale_order(text,jsonb,jsonb)'::regprocedure);
  payment text := pg_get_functiondef('public.post_customer_payment_internal(text,jsonb)'::regprocedure);
  sale_anchor constant text := '  debt := total - paid;';
  payment_anchor constant text := $old$metadata::text, timezone('UTC', clock_timestamp())$old$;
BEGIN
  IF cardinality(string_to_array(sale, sale_anchor)) <> 2 OR
     cardinality(string_to_array(payment, payment_anchor)) <> 2 THEN
    RAISE EXCEPTION 'Unexpected checkout or customer payment definition';
  END IF;
  EXECUTE replace(sale, sale_anchor, $new$  IF customer_id IS NOT NULL AND p_original IS NULL THEN
    sold_at := public.next_customer_ledger_time(customer_id);
    moved_at := sold_at;
  END IF;
$new$ || sale_anchor);
  EXECUTE replace(payment, payment_anchor, 'metadata::text, public.next_customer_ledger_time(customer.id)');
END;
$migration$;

CREATE FUNCTION public.prevent_removal_of_draft_customer()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public."AuditLog"
    WHERE action = 'ORDER_EDIT_DRAFT' AND id LIKE 'order-draft:sale:%'
      AND public.read_order_audit_metadata(reason)->>'customerId' = OLD.id
  ) THEN
    RAISE foreign_key_violation USING MESSAGE = 'active_invoice_draft', CONSTRAINT = 'active_invoice_draft';
  END IF;
  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_removal_of_draft_customer() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER keep_draft_customer
BEFORE DELETE ON public."Customer"
FOR EACH ROW EXECUTE FUNCTION public.prevent_removal_of_draft_customer();

NOTIFY pgrst, 'reload schema';

COMMIT;
