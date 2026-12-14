BEGIN;
SET LOCAL lock_timeout='5s';

-- A reconciled physical count, never inferred from credit sales or write-offs.
CREATE TABLE zone_internal.drawer(id text PRIMARY KEY, name text NOT NULL, counted numeric NOT NULL DEFAULT 0);
INSERT INTO zone_internal.drawer VALUES('main','Main',0);
CREATE TRIGGER zone_change AFTER UPDATE ON zone_internal.drawer FOR EACH ROW EXECUTE FUNCTION zone_internal.capture();
CREATE FUNCTION zone_internal.clear_count() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  UPDATE zone_internal.drawer SET counted=0;
  RETURN NULL;
END $$;
CREATE TRIGGER zone_before_reset BEFORE TRUNCATE ON public."AuditLog" FOR EACH STATEMENT EXECUTE FUNCTION zone_internal.clear_count();

-- Correct a fixed discount or the payment recorded at issue. Keep the original
-- unit prices, distribute net cents cumulatively, never edit refunded lines.
CREATE FUNCTION zone_internal.invoice_terms(p_id text, field text, amount numeric)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE inv public."Invoice"%ROWTYPE; gross numeric; net numeric; paid numeric; diff numeric; live numeric;
BEGIN
  SELECT * INTO STRICT inv FROM public."Invoice" WHERE id=p_id;
  IF EXISTS(SELECT FROM public."Refund" WHERE "invoiceId"=p_id) THEN RAISE EXCEPTION 'has_returns'; END IF;
  SELECT balance INTO live FROM public."Customer" WHERE id=inv."customerId" FOR UPDATE NOWAIT;
  paid:=inv."amountPaid";
  net:=inv."totalAmount";
  IF field='discountValue' THEN
    SELECT sum(round(i.quantity*i."unitPrice",2)) INTO gross FROM public."InvoiceItem" i WHERE i."invoiceId"=p_id;
    IF gross IS NULL OR gross<=0 OR amount>gross OR inv."discountType"='PERCENTAGE'
       OR gross-inv."discountValue"<>net THEN RAISE EXCEPTION 'discount_conflict'; END IF;
    net:=gross-amount;
  ELSE paid:=amount; END IF;
  diff:=(net-paid)-(inv."totalAmount"-inv."amountPaid");
  IF (inv."customerId" IS NULL AND diff<>0) OR (live+diff<0) OR paid>net OR inv."currentBalance"+diff<0
     OR EXISTS(SELECT FROM public."Invoice" i WHERE i."customerId"=inv."customerId" AND i.date>inv.date AND
         least(i."previousBalance",i."currentBalance")+diff<0)
     OR EXISTS(SELECT FROM public."AuditLog" l WHERE l.action='CUSTOMER_PAYMENT' AND status AND l.timestamp>inv.date
       AND public.read_order_audit_metadata(l.reason)->>'customerId'=inv."customerId")
  THEN RAISE EXCEPTION 'review_later_activity'; END IF;
  IF field='discountValue' THEN
    WITH lines AS (
      SELECT id,round(quantity*"unitPrice",2) line_amount,sum(round(quantity*"unitPrice",2)) OVER(ORDER BY id) running
      FROM public."InvoiceItem" WHERE "invoiceId"=p_id
    )
    UPDATE public."InvoiceItem" i SET subtotal=round(running*net/gross,2)-round((running-line_amount)*net/gross,2)
    FROM lines WHERE lines.id=i.id;
  END IF;
  UPDATE public."Invoice" SET "totalAmount"=net, "amountPaid"=paid, "currentBalance"="currentBalance"+diff,
    "discountValue"=CASE WHEN field='discountValue' THEN amount ELSE "discountValue" END,
    "discountType"=CASE WHEN field='discountValue' THEN CASE WHEN amount>0 THEN 'FIXED' END ELSE "discountType" END
    WHERE id=p_id;
  IF inv."customerId" IS NOT NULL THEN PERFORM public.apply_sale_balance(inv."customerId",inv.date,diff); END IF;
END $$;

CREATE FUNCTION zone_internal.editor(p_actor text,p_id text,input jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog AS $$
<<editor>>
DECLARE
 entity text:=input->>'entity';
 field text:=input->>'field';
 val text:=btrim(input->>'value');
 why text:=btrim(input->>'note');
 permitted text[];
 relation text;
 label text;
 snapshot jsonb; records jsonb;
 previous jsonb;
 price numeric;
 old_change zone_internal.changes%ROWTYPE;
 undo bigint:=(input->>'undo')::bigint;
 k text:='editor:'||p_actor||':'||(input->>'requestId')::uuid::text;
 fp text:=md5(input::text);
 cached zone_internal.requests%ROWTYPE;
 result jsonb;
 entry_id bigint;
BEGIN
  -- Identifiers are selected from fixed lists, never taken from request SQL.
  CASE entity
    WHEN 'User' THEN permitted:=ARRAY['baseSalary','commissionRate'];
    WHEN 'Expense' THEN permitted:=ARRAY['description','amount','category','date'];
    WHEN 'Product' THEN permitted:=ARRAY['costPrice','baseSellingPrice','wholesalePrice','retailPrice','lowestWholesalePrice','lowestRetailPrice','defectiveStock','name','sku','unit'];
    WHEN 'Customer' THEN permitted:=ARRAY['name','phone','address','governorate'];
    WHEN 'Supplier' THEN permitted:=ARRAY['name','phone','address'];
    WHEN 'Invoice' THEN permitted:=ARRAY['discountValue','amountPaid'];
    WHEN 'Inventory' THEN permitted:=ARRAY['quantity'];
    WHEN 'drawer' THEN permitted:=ARRAY['counted'];
    ELSE RETURN '{"error":"invalid_kind"}';
  END CASE;
  relation:=format('%I.%I',CASE WHEN entity='drawer' THEN 'zone_internal' ELSE 'public' END,entity);
  label:=CASE entity
    WHEN 'Expense' THEN 't.description'
    WHEN 'Invoice' THEN 'concat_ws('' · '',t."customerName",t.id,t."totalAmount"::numeric(18,2))'
    WHEN 'Inventory' THEN '(SELECT concat_ws('' · '',p.name,p.sku,l.name) FROM public."Product" p,public."Location" l WHERE p.id=t."productId" AND l.id=t."locationId")'
    WHEN 'User' THEN 'coalesce(t.name,t.username)'
    ELSE 't.name' END;
  IF NOT input ? 'value' THEN
    EXECUTE format('SELECT coalesce(jsonb_agg(q),''[]''::jsonb) FROM (
      SELECT t.id,%s AS name, md5((to_jsonb(t)-''password'')::text) AS version,
       (SELECT jsonb_object_agg(key,value) FROM jsonb_each(to_jsonb(t)) WHERE key=ANY($1)) AS fields
      FROM %s t WHERE ($2='''' OR strpos(lower(concat_ws('' '',t.id,%s)),lower($2))>0)
      ORDER BY %s,t.id LIMIT 40) q',label,relation,label,label)
    INTO records USING permitted,coalesce(input->>'search','');
    RETURN jsonb_build_object('records',records);
  END IF;
  IF k IS NULL OR field IS NULL OR NOT field=ANY(permitted) OR coalesce(length(why),0) NOT BETWEEN 1 AND 500
    OR val IS NULL OR length(val)>500 THEN RETURN '{"error":"invalid_value"}'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(k,0));
  SELECT * INTO cached FROM zone_internal.requests WHERE request_key=k;
  IF FOUND THEN
    IF cached.fingerprint<>fp THEN RETURN '{"error":"request_conflict"}'; END IF;
    RETURN cached.result;
  END IF;
  EXECUTE format('SELECT to_jsonb(t)-''password'' FROM %s t WHERE id=$1 FOR UPDATE',relation) INTO snapshot USING p_id;
  IF snapshot IS NULL OR md5(snapshot::text) IS DISTINCT FROM input->>'version' THEN RETURN '{"error":"changed"}'; END IF;
  previous:=snapshot->field;
  IF undo IS NOT NULL THEN
    SELECT * INTO old_change FROM zone_internal.changes WHERE seq=undo AND changes.entity=editor.entity AND ref=p_id AND kind='UPDATE' AND undo_of IS NULL;
    IF NOT FOUND OR old_change.after_row->field IS DISTINCT FROM previous
      OR old_change.before_row->>field IS DISTINCT FROM val
      OR EXISTS(SELECT FROM zone_internal.changes WHERE undo_of=undo)
    THEN RETURN '{"error":"changed"}'; END IF;
  END IF;
  PERFORM set_config('zone.note',why,true);
  IF field IN ('description','category','name','sku','unit','phone','address','governorate') THEN
    IF (field IN ('description','name','sku','unit') AND val='') OR val=previous#>>'{}' THEN RETURN '{"error":"invalid_value"}'; END IF;
    EXECUTE format('UPDATE %s SET %I=$1 WHERE id=$2',relation,field) USING val,p_id;
  ELSIF field='date' THEN
    IF val !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN RETURN '{"error":"invalid_value"}';END IF;
    UPDATE public."Expense" SET date=val::date,"updatedAt"=timezone('UTC',now()) WHERE id=p_id;
  ELSE
    price:=val::numeric;
    IF price NOT BETWEEN 0 AND 1000000000000 OR price=(previous#>>'{}')::numeric
      OR (field='commissionRate' AND (price>1 OR round(price,6)<>price))
      OR (field<>'commissionRate' AND round(price,2)<>price)
      OR (field IN ('quantity','defectiveStock') AND (trunc(price)<>price OR price>2147483647))
      OR (field='amount' AND price=0) THEN RETURN '{"error":"invalid_value"}'; END IF;
    IF entity='Invoice' THEN
      PERFORM zone_internal.invoice_terms(p_id,field,price);
    ELSIF entity='Inventory' THEN
      result:=public.reconcile_stocktake(p_actor,(input->>'requestId')::uuid,snapshot->>'locationId',
        jsonb_build_array(jsonb_build_object('productId',snapshot->>'productId','inventoryId',p_id,'revision',snapshot->'revision',
          'currentStock',snapshot->'quantity','actualStock',price,'reason',why)));
      IF result?'error' THEN RETURN result; END IF;
    ELSE
      EXECUTE format('UPDATE %s SET %I=$1 WHERE id=$2',relation,field) USING price,p_id;
    END IF;
  END IF;
  SELECT seq INTO entry_id FROM zone_internal.changes c WHERE c.entity=editor.entity AND c.ref=p_id AND c.kind='UPDATE'
    AND c.actor=p_actor ORDER BY seq DESC LIMIT 1;
  IF undo IS NOT NULL THEN UPDATE zone_internal.changes SET undo_of=undo WHERE seq=entry_id; END IF;
  INSERT INTO public."AuditLog"(id,"userId",action,details,reason,timestamp)
    VALUES(k,p_actor,'MANUAL_UPDATE',format('%s • %s • %s',entity,field,why),
    jsonb_build_object('ref',p_id,'field',field,'old',previous,'new',val,'undo',undo,'seq',entry_id)::text,timezone('UTC',clock_timestamp()));
  result:=jsonb_build_object('saved',k);
  INSERT INTO zone_internal.requests VALUES(k,fp,result);
  RETURN result;
EXCEPTION
 WHEN raise_exception THEN RETURN jsonb_build_object('error',SQLERRM);
 WHEN invalid_text_representation OR numeric_value_out_of_range OR unique_violation OR lock_not_available OR datetime_field_overflow
   THEN RETURN '{"error":"invalid_value"}';
END $$;
COMMIT;
