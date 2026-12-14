BEGIN;
SET LOCAL lock_timeout = '5s';

-- Keep retry results and old/new values out of the exposed API schema.
CREATE SCHEMA zone_internal;
REVOKE ALL ON SCHEMA zone_internal FROM PUBLIC, authenticated, anon, service_role;
CREATE TABLE zone_internal.requests (
  request_key text PRIMARY KEY, fingerprint text NOT NULL, result jsonb NOT NULL
);
CREATE TABLE zone_internal.changes (
  seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  recorded timestamptz NOT NULL DEFAULT clock_timestamp(),
  actor text, origin text, kind text NOT NULL, entity text NOT NULL, ref text NOT NULL,
  before_row jsonb, after_row jsonb, note text, undo_of bigint UNIQUE
);
CREATE INDEX changes_ref ON zone_internal.changes(entity,ref,seq DESC);

CREATE FUNCTION zone_internal.capture() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  a jsonb := to_jsonb(OLD) - ARRAY['password','updatedAt','image'];
  b jsonb := to_jsonb(NEW) - ARRAY['password','updatedAt','image'];
  actor_id text := nullif(current_setting('zone.actor',true),'');
BEGIN
  IF a IS NOT DISTINCT FROM b THEN RETURN NULL; END IF;
  IF TG_TABLE_NAME = 'AuditLog' AND coalesce(b,a)->>'action' NOT IN
      ('CUSTOMER_PAYMENT','SUPPLIER_PAYMENT','SUPPLIER_SUPPLY','SUPPLIER_RETURN',
       'CUSTOMER_BALANCE_ADJUSTMENT','SUPPLIER_BALANCE_ADJUSTMENT','ORDER_REFUND') THEN RETURN NULL; END IF;
  INSERT INTO zone_internal.changes(actor,origin,kind,entity,ref,before_row,after_row,note)
  VALUES (coalesce(actor_id, auth.uid()::text, b->>'createdById', CASE WHEN TG_OP='INSERT' THEN b->>'userId' END),
    nullif(current_setting('zone.origin',true),''), TG_OP, TG_TABLE_NAME, coalesce(b,a)->>'id', a,b,
    nullif(current_setting('zone.note',true),''));
  RETURN NULL;
END $$;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['Customer','Supplier','Expense','Product','Inventory','Invoice','InvoiceItem','Refund','RefundItem','Transaction','TransactionItem','User','Category','AuditLog'] LOOP
    EXECUTE format('CREATE TRIGGER zone_change AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION zone_internal.capture()',t);
  END LOOP;
END $$;

-- Keep native business reset atomic without changing the established row counts.
CREATE FUNCTION zone_internal.reset_journal() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  TRUNCATE zone_internal.requests,zone_internal.changes;
  RETURN NULL;
END $$;
CREATE TRIGGER zone_clear_after_reset AFTER TRUNCATE ON public."AuditLog"
FOR EACH STATEMENT EXECUTE FUNCTION zone_internal.reset_journal();

-- Preserve the legacy signatures for in-flight checkouts. New callers supply a
-- random stable identifier. Changed payloads cannot replay an unrelated result.
ALTER FUNCTION public.post_customer_payment(text,jsonb) RENAME TO post_customer_payment_internal;
REVOKE ALL ON FUNCTION public.post_customer_payment_internal(text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION zone_internal.once(p_actor text, operation text, payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE
  k text := p_actor || ':' || operation || ':' || (payload->>'requestId')::uuid::text;
  fp text := md5((payload - 'origin')::text);
  old_result zone_internal.requests%ROWTYPE;
  answer jsonb;
  exp_id text;
BEGIN
  IF NOT EXISTS(SELECT FROM public."User" WHERE id=p_actor AND role <> 'READ_ONLY') THEN
    RETURN '{"error":"forbidden"}';
  END IF;
  PERFORM set_config('zone.actor',p_actor,true),set_config('zone.origin',coalesce(payload->>'origin',''),true);
  IF operation='payment' AND NOT EXISTS(SELECT FROM public."User" WHERE id=p_actor AND
    (role='ROOT' OR 'customers'=ANY(permissions) OR (coalesce(cardinality(permissions),0)=0 AND role IN ('ADMIN','ACCOUNTANT','SALESPERSON'))))
    THEN RETURN '{"error":"forbidden"}'; END IF;
  IF k IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(k,0));
    SELECT * INTO old_result FROM zone_internal.requests WHERE request_key=k;
    IF FOUND THEN
      IF old_result.fingerprint <> fp THEN RETURN '{"error":"request_conflict"}'; END IF;
      RETURN old_result.result;
    END IF;
  END IF;
  CASE operation
  WHEN 'sale' THEN
    IF payload ? 'balanceCorrection' AND (length(payload->>'balanceReason') > 300 OR
      (k IS NOT NULL AND coalesce(btrim(payload->>'balanceReason'),'')='')) THEN RETURN '{"error":"invalid_order"}'; END IF;
    PERFORM set_config('zone.note',coalesce(payload->>'balanceReason',''),true);
    answer := public.post_sale_order(p_actor,payload);
  WHEN 'payment' THEN
    answer := public.post_customer_payment_internal(p_actor,payload);
  WHEN 'expense' THEN
    IF k IS NULL OR NOT EXISTS(SELECT FROM public."User" WHERE id=p_actor AND
       (role='ROOT' OR 'expenses'=ANY(permissions) OR (coalesce(cardinality(permissions),0)=0 AND role IN ('ADMIN','ACCOUNTANT'))))
      OR coalesce((payload->>'amount')::numeric,0) NOT BETWEEN 0.01 AND 1000000000000
      OR round((payload->>'amount')::numeric,2) <> (payload->>'amount')::numeric
      OR coalesce(length(btrim(payload->>'description')),0) NOT BETWEEN 1 AND 1000 THEN RETURN '{"error":"invalid_expense"}'; END IF;
    exp_id := gen_random_uuid()::text;
    INSERT INTO public."Expense"(id,description,amount,category,date,"userId","createdById","updatedAt")
    VALUES (exp_id,payload->>'description',(payload->>'amount')::numeric,payload->>'category',
      coalesce((payload->>'date')::timestamptz,now()) AT TIME ZONE 'UTC',payload->>'userId',p_actor,timezone('UTC',now()));
    answer := jsonb_build_object('id',exp_id);
  ELSE RAISE EXCEPTION 'unknown operation';
  END CASE;
  IF k IS NOT NULL AND NOT (answer ? 'error') THEN
    INSERT INTO zone_internal.requests VALUES(k,fp,answer);
  END IF;
  RETURN answer;
END $$;
CREATE OR REPLACE FUNCTION public.create_sale_order(p_actor text,p_payload jsonb)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog
AS $$ SELECT zone_internal.once(p_actor,'sale',p_payload) $$;
CREATE FUNCTION public.post_customer_payment(p_actor text,p_payload jsonb)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog
AS $$ SELECT zone_internal.once(p_actor,'payment',p_payload) $$;
REVOKE ALL ON FUNCTION public.post_customer_payment(text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.post_customer_payment(text,jsonb) TO service_role;

DO $$
DECLARE def text := pg_get_functiondef('public.post_sale_order(text,jsonb,jsonb)'::regprocedure);
  anchor text := '''delta'', previous_balance - customer.balance';
BEGIN
  IF strpos(def,anchor)=0 THEN RAISE EXCEPTION 'Unexpected checkout function'; END IF;
  EXECUTE replace(def,anchor,anchor || ', ''note'', p_payload->>''balanceReason'', ''origin'', p_payload->>''origin''');
END $$;

-- Attach the verified operator to trigger snapshots for existing RPCs too.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT p.proargnames[1] actor,pg_get_functiondef(p.oid) def FROM pg_proc p
    WHERE p.pronamespace='public'::regnamespace AND p.proname IN
      ('record_order_refund','manage_payment_correction','manage_supplier_return','correct_supplier_receipt',
       'record_supplier_ledger_entry','record_supplier_stock_receipt','correct_sale_invoice','cancel_sale_invoice',
       'cancel_supplier_receipt','manage_order_draft','reconcile_stocktake','set_product_archive')
       AND p.proargnames[1] IN ('p_actor','p_actor_id') AND p.prolang=(SELECT oid FROM pg_language WHERE lanname='plpgsql')
  LOOP
    EXECUTE regexp_replace(r.def,E'\nBEGIN\n',E'\nBEGIN\n  PERFORM set_config(''zone.actor'','||r.actor||E',true);\n');
  END LOOP;
END $$;

CREATE FUNCTION zone_internal.statement(p_kind text,p_id text,live numeric) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
WITH logs AS (
  SELECT l.*, public.read_order_audit_metadata(l.reason) meta FROM public."AuditLog" l
  WHERE l.status AND l.action IN ('CUSTOMER_PAYMENT','CUSTOMER_BALANCE_ADJUSTMENT',
    'SUPPLIER_SUPPLY','SUPPLIER_PAYMENT','SUPPLIER_RETURN','SUPPLIER_BALANCE_ADJUSTMENT')
  AND strpos(l.reason,p_id)>0
), entries AS (
  SELECT id, date AS at_time, 'SALE' AS label,"userId" actor, "totalAmount"-"amountPaid" delta,
    null::text note,null::text undo,null::text origin,id AS doc,"totalAmount" total,"amountPaid" paid
    FROM public."Invoice" WHERE p_kind='customer' AND "customerId"=p_id
  UNION ALL
  SELECT r.id,r."createdAt",'REFUND',r."userId",-coalesce(r."debtApplied",0),
    CASE WHEN r."debtApplied" IS NULL THEN 'legacy' ELSE r.reason END,NULL,NULL,r."invoiceId",r."totalAmount",NULL
    FROM public."Refund" r JOIN public."Invoice" i ON i.id=r."invoiceId" WHERE p_kind='customer' AND i."customerId"=p_id
  UNION ALL
  SELECT id,timestamp,action,"userId",
    CASE action WHEN 'CUSTOMER_PAYMENT' THEN -(meta->>'amount')::numeric
      WHEN 'SUPPLIER_SUPPLY' THEN (meta->>'totalAmount')::numeric-(meta->>'amountPaid')::numeric
      WHEN 'SUPPLIER_PAYMENT' THEN -(meta->>'amountPaid')::numeric
      WHEN 'SUPPLIER_RETURN' THEN -(meta->>'creditAmount')::numeric
      ELSE (meta->>'delta')::numeric END,
    coalesce(meta->>'note',meta->>'notes'),meta->>'undo',meta->>'origin',coalesce(meta->>'receiptId',id),
    (meta->>'totalAmount')::numeric,(meta->>'amountPaid')::numeric
  FROM logs WHERE meta->>(p_kind||'Id')=p_id AND action LIKE upper(p_kind)||'_%'
), ordered AS (
  SELECT *, live - coalesce(sum(delta) OVER (ORDER BY at_time DESC,(label='CUSTOMER_BALANCE_ADJUSTMENT'),id DESC
    ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING),0) AS closing FROM entries
)
SELECT coalesce(jsonb_agg(jsonb_build_object('id',e.id,'at',e.at_time,'label',label,
  'actor',coalesce(u.name,u.username,e.actor),'delta',delta,'before',closing-delta,'after',closing,
  'note',note,'undo',undo,'origin',origin,'doc',doc,'total',total,'paid',paid)
  ORDER BY at_time, (label='CUSTOMER_BALANCE_ADJUSTMENT') DESC,e.id),'[]')
FROM ordered e LEFT JOIN public."User" u ON u.id=e.actor;
$$;

CREATE FUNCTION zone_internal.account(p_actor text,p_kind text,p_id text,input jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE
  live numeric; target numeric; party text; permitted boolean; can_edit boolean;
  ref text := 'adj:'||(input->>'requestId')::uuid::text;
  undo text := nullif(input->>'undo','');
  why text := btrim(input->>'note');
  old_log public."AuditLog"%ROWTYPE;
  meta jsonb;
  action_name text := upper(p_kind)||'_BALANCE_ADJUSTMENT';
  stamp timestamp;
BEGIN
  SELECT role='ROOT' OR (role<>'READ_ONLY' AND (CASE WHEN p_kind='customer' THEN 'customers' ELSE 'movements' END =ANY(permissions)
    OR (coalesce(cardinality(permissions),0)=0 AND (role='ADMIN' OR (p_kind='customer' AND role IN ('ACCOUNTANT','SALESPERSON')))))),
    role IN ('ROOT','ADMIN','ACCOUNTANT') OR 'adjust_balances'=ANY(permissions)
  INTO permitted,can_edit FROM public."User" WHERE id=p_actor;
  IF permitted IS NOT TRUE OR (input ? 'value' AND can_edit IS NOT TRUE) THEN RETURN '{"error":"forbidden"}'; END IF;
  IF p_kind='customer' THEN
    SELECT balance,name INTO live,party FROM public."Customer" WHERE id=p_id FOR UPDATE;
  ELSE
    SELECT balance,name INTO live,party FROM public."Supplier" WHERE id=p_id FOR UPDATE;
  END IF;
  IF live IS NULL THEN RETURN '{"error":"missing"}'; END IF;
  IF input ? 'value' THEN
    SELECT * INTO old_log FROM public."AuditLog" WHERE id=ref;
    IF FOUND THEN
      IF old_log."userId"=p_actor AND old_log.action=action_name AND public.read_order_audit_metadata(old_log.reason)->>'fp'=md5(input::text)
        THEN RETURN jsonb_build_object('saved',ref); END IF;
      RETURN '{"error":"request_conflict"}';
    END IF;
    IF live IS DISTINCT FROM (input->>'expected')::numeric THEN RETURN '{"error":"balance_changed"}'; END IF;
    target := (input->>'value')::numeric;
    IF undo IS NOT NULL THEN
      SELECT public.read_order_audit_metadata(reason) INTO meta FROM public."AuditLog" WHERE id=undo AND action=action_name AND status;
      IF meta->>(p_kind||'Id') IS DISTINCT FROM p_id OR meta->>'undo' IS NOT NULL
        OR target IS DISTINCT FROM live-(meta->>'delta')::numeric OR EXISTS (
          SELECT FROM public."AuditLog" WHERE action=action_name AND status AND public.read_order_audit_metadata(reason)->>'undo'=undo
        ) THEN RETURN '{"error":"cannot_undo"}'; END IF;
    END IF;
    IF ref IS NULL OR target IS NULL OR target NOT BETWEEN 0 AND 1000000000000 OR target<>round(target,2)
      OR live=target OR coalesce(length(why),0) NOT BETWEEN 1 AND 500 THEN RETURN '{"error":"invalid_value"}'; END IF;
    PERFORM set_config('zone.note',why,true);
    stamp := date_trunc('milliseconds',timezone('UTC',clock_timestamp()));
    IF p_kind='customer' THEN
      UPDATE public."Customer" SET balance=target,"updatedAt"=stamp WHERE id=p_id;
    ELSE
      UPDATE public."Supplier" SET balance=target,"updatedAt"=stamp WHERE id=p_id;
    END IF;
    meta := jsonb_build_object(p_kind||'Id',p_id,'previousBalance',live,'newBalance',target,
      'delta',target-live,'note',why,'origin',input->>'origin','undo',undo,'fp',md5(input::text));
    INSERT INTO public."AuditLog"(id,"userId",action,details,reason,timestamp)
    VALUES(ref,p_actor,action_name,format('%s • %s → %s • %s',party,trim_scale(live),target,why),meta::text,stamp);
    RETURN jsonb_build_object('saved',ref);
  END IF;
  RETURN jsonb_build_object('balance',live,'name',party,'editable',can_edit,'rows',zone_internal.statement(p_kind,p_id,live));
END $$;

CREATE FUNCTION public.zone_operations(p_actor text,p_kind text,p_id text,p_input jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  administrator boolean; result jsonb;
BEGIN
  SELECT role='ROOT' OR (role='ADMIN' AND coalesce(cardinality(permissions),0)=0)
    INTO administrator FROM public."User" WHERE id=p_actor;
  IF NOT FOUND THEN RETURN '{"error":"forbidden"}'; END IF;
  PERFORM set_config('zone.actor',p_actor,true),set_config('zone.origin',coalesce(p_input->>'origin',''),true);
  IF p_kind IN ('customer','supplier') THEN RETURN zone_internal.account(p_actor,p_kind,p_id,p_input); END IF;
  IF p_kind='expense' THEN RETURN zone_internal.once(p_actor,'expense',p_input); END IF;
  IF administrator IS NOT TRUE THEN RETURN '{"error":"forbidden"}'; END IF;
  IF p_kind='journal' THEN
    SELECT jsonb_build_object('changes',coalesce(jsonb_agg(to_jsonb(c) ORDER BY c.seq DESC),'[]')) INTO result FROM (
      SELECT j.*,coalesce(u.name,u.username,j.actor) AS username
      FROM zone_internal.changes j LEFT JOIN public."User" u ON u.id=j.actor
      WHERE (nullif(p_input->>'before','') IS NULL OR j.seq < (p_input->>'before')::bigint)
        AND (nullif(p_input->>'entity','') IS NULL OR j.entity=p_input->>'entity')
        AND (nullif(p_input->>'originFilter','') IS NULL OR j.origin=p_input->>'originFilter')
        AND (nullif(p_input->>'start','') IS NULL OR j.recorded >= (p_input->>'start')::timestamp AT TIME ZONE 'Africa/Cairo')
        AND (nullif(p_input->>'end','') IS NULL OR j.recorded < (p_input->>'end')::timestamp AT TIME ZONE 'Africa/Cairo')
        AND (nullif(p_input->>'search','') IS NULL OR strpos(lower(concat_ws(' ',j.ref,j.note,u.name,u.username,j.actor,
          j.before_row::text,j.after_row::text)),lower(p_input->>'search'))>0)
        AND (coalesce(p_input->>'direction','') <> 'undo' OR j.undo_of IS NOT NULL OR
             public.read_order_audit_metadata(j.after_row->>'reason')->>'undo' IS NOT NULL)
        AND ((coalesce(p_input->>'direction','') IN ('','undo') AND coalesce(p_input->>'min','')='' AND coalesce(p_input->>'max','')='')
          OR EXISTS(
            SELECT FROM jsonb_each(j.after_row) v
            WHERE jsonb_typeof(v.value)='number' AND jsonb_typeof(j.before_row->v.key)='number'
              AND v.key NOT IN ('revision') AND j.before_row->v.key <> v.value
              AND CASE WHEN jsonb_typeof(v.value)='number' AND jsonb_typeof(j.before_row->v.key)='number' THEN
                abs((v.value::text)::numeric-(j.before_row->>v.key)::numeric)
                BETWEEN coalesce(nullif(p_input->>'min','')::numeric,0) AND coalesce(nullif(p_input->>'max','')::numeric,1e15)
                AND CASE p_input->>'direction' WHEN 'increase' THEN v.value>j.before_row->v.key
                  WHEN 'decrease' THEN v.value<j.before_row->v.key WHEN 'zero' THEN v.value='0'::jsonb ELSE true END END))
      ORDER BY j.seq DESC LIMIT 50
    ) c;
    RETURN result;
  END IF;
  IF p_kind='editor' THEN RETURN zone_internal.editor(p_actor,p_id,p_input); END IF;
  RETURN '{"error":"invalid_kind"}';
END $$;
REVOKE ALL ON FUNCTION public.zone_operations(text,text,text,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.zone_operations(text,text,text,jsonb) TO service_role;
NOTIFY pgrst,'reload schema';
COMMIT;
