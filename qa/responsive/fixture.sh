#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."
offset=${ZONE_QA_PORT_OFFSET:-0}
[[ "$offset" =~ ^(0|[1-9][0-9]{0,2}|1000)$ ]]
db=zone-prototype-qa-db-$offset
rest=zone-prototype-qa-rest-$offset
if (( offset == 0 )); then db=zone-prototype-qa-db; rest=zone-prototype-qa-rest; fi
db_port=$((54472 + offset))
rest_port=$((4474 + offset))

case "${1:-}" in
  stop)
    podman stop --time 3 "$rest" "$db"
    exit
    ;;
  start) ;;
  *) echo 'Usage: fixture.sh start|stop' >&2; exit 1 ;;
esac

trap 'podman stop --time 3 "$rest" "$db" >/dev/null 2>&1 || true' ERR
podman run --pull=never --detach --rm --name "$db" \
  -p "127.0.0.1:$db_port:5432" -e POSTGRES_USER=fixture -e POSTGRES_PASSWORD=local-fixture-only \
  -e POSTGRES_DB=zone_erp_prototype docker.io/library/postgres:17
for i in {1..30}; do
  if podman exec "$db" pg_isready -h 127.0.0.1 -U fixture -d zone_erp_prototype >/dev/null; then break; fi
  sleep 1
done
psql_fixture() {
  podman exec -i "$db" psql -Xq -v ON_ERROR_STOP=1 -U fixture -d zone_erp_prototype "$@"
}
psql_fixture <<'SQL'
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role BYPASSRLS;
GRANT anon, authenticated, service_role TO fixture;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE SQL STABLE AS $$
SELECT (nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'sub')::uuid
$$;
GRANT USAGE ON SCHEMA auth TO authenticated, anon, service_role;
SQL
psql_fixture < qa/responsive/schema.sql
for ordinal in 001 002 004 005 006 007 008 009 010 013 014 015 016 017 018 019 021 022 023 024 025 026 027 028 029 030 031; do
  psql_fixture < supabase/migrations/"$ordinal"*.sql
done
podman run --pull=never --detach --rm --name "$rest" --network host \
  -e PGRST_SERVER_HOST=127.0.0.1 -e "PGRST_SERVER_PORT=$rest_port" \
  -e "PGRST_DB_URI=postgresql://fixture:local-fixture-only@127.0.0.1:$db_port/zone_erp_prototype" \
  -e PGRST_DB_SCHEMAS=public -e PGRST_DB_ANON_ROLE=anon \
  -e PGRST_JWT_SECRET=zone-responsive-prototype-local-key-only-4474 docker.io/postgrest/postgrest:v14.17
