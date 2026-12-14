BEGIN;
CREATE TABLE zone_internal.favorites (
  actor text NOT NULL REFERENCES public."User"(id) ON DELETE CASCADE,
  product text NOT NULL REFERENCES public."Product"(id) ON DELETE CASCADE,
  selected boolean NOT NULL,
  PRIMARY KEY(actor,product)
);
REVOKE ALL ON zone_internal.favorites FROM PUBLIC, anon, authenticated;

-- Retain deselections so a newly upgraded device cannot re-import removed stars.
CREATE FUNCTION public.sync_sale_favorites(p_actor text,p_changes jsonb,p_import jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF NOT EXISTS (SELECT FROM public."User" WHERE id=p_actor AND role<>'READ_ONLY'
    AND (role='ROOT' OR 'sales'=ANY(permissions) OR
        (coalesce(cardinality(permissions),0)=0 AND role IN ('ADMIN','SALESPERSON'))))
 THEN RETURN '{"error":"forbidden"}'; END IF;
 IF jsonb_typeof(p_changes) IS DISTINCT FROM 'object' OR jsonb_typeof(p_import) IS DISTINCT FROM 'array'
    OR octet_length(p_changes::text)+octet_length(p_import::text)>500000
 THEN RETURN '{"error":"invalid"}'; END IF;
 IF p_changes <> '{}' OR p_import <> '[]' THEN
   PERFORM pg_advisory_xact_lock(hashtextextended('favorites:'||p_actor,0));
   INSERT INTO zone_internal.favorites
    SELECT p_actor,id,true FROM public."Product"
    WHERE id IN (SELECT jsonb_array_elements_text(p_import)) AND "archivedAt" IS NULL
    ON CONFLICT DO NOTHING;
   INSERT INTO zone_internal.favorites
    SELECT p_actor,p.id,c.value::boolean FROM jsonb_each(p_changes) c JOIN public."Product" p ON p.id=c.key
    WHERE jsonb_typeof(c.value)='boolean' AND (p."archivedAt" IS NULL OR c.value='false')
    ON CONFLICT(actor,product) DO UPDATE SET selected=excluded.selected;
 END IF;
 RETURN jsonb_build_object('ids',coalesce((SELECT jsonb_agg(f.product ORDER BY f.product)
   FROM zone_internal.favorites f JOIN public."Product" p ON p.id=f.product
   WHERE f.actor=p_actor AND f.selected AND p."archivedAt" IS NULL),'[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.sync_sale_favorites(text,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.sync_sale_favorites(text,jsonb,jsonb) TO service_role;

-- Include only this new dependent table in the existing guarded reset.
DO $migration$
DECLARE
 definition text := pg_get_functiondef('public.reset_business_data(text)'::regprocedure);
 target text := $sql$EXECUTE 'TRUNCATE TABLE ' || tables_sql || ' CONTINUE IDENTITY RESTRICT'$sql$;
BEGIN
 IF strpos(definition,target)=0 THEN RAISE EXCEPTION 'Unexpected business reset definition'; END IF;
 EXECUTE replace(definition,target,
   $sql$EXECUTE 'TRUNCATE TABLE zone_internal.favorites, ' || tables_sql || ' CONTINUE IDENTITY RESTRICT'$sql$);
END $migration$;
COMMIT;
