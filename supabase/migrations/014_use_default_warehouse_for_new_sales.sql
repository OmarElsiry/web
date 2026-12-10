DO $migration$
DECLARE
  definition text := pg_get_functiondef('public.post_sale_order(text,jsonb,jsonb)'::regprocedure);
  previous_lookup constant text := 'SELECT id INTO location_id FROM public."Location" ORDER BY type, name, id LIMIT 1;';
  default_lookup constant text := 'SELECT id INTO location_id FROM public."Location" WHERE type = ''WAREHOUSE'' ORDER BY name, id LIMIT 1;';
  lookup_count integer;
BEGIN
  IF strpos(definition, default_lookup) > 0 THEN
    RETURN;
  END IF;

  lookup_count := (length(definition) - length(replace(definition, previous_lookup, ''))) / length(previous_lookup);
  IF lookup_count <> 1 THEN
    RAISE EXCEPTION 'The default stock location lookup in post_sale_order differs from the expected definition';
  END IF;

  -- New sales draw from the warehouse. Historical drafts retain their recorded location.
  PERFORM set_config('lock_timeout', '5s', true);
  EXECUTE replace(definition, previous_lookup, default_lookup);
END;
$migration$;
