BEGIN;
INSERT INTO public."User"(id,username,password,role,"updatedAt") VALUES
  ('journal-operator','journal-operator','fixture','ROOT',now()),
  ('journal-target','journal-target','fixture','SALESPERSON',now());

SET LOCAL ROLE service_role;
SET LOCAL request.headers = '{"x-zone-actor":"journal-operator","x-zone-origin":"mobile"}';
UPDATE public."User" SET permissions = ARRAY['sales','customers'] WHERE id='journal-target';
RESET ROLE;

DO $$
BEGIN
  ASSERT EXISTS (
    SELECT 1 FROM zone_internal.changes WHERE entity='User' AND ref='journal-target' AND kind='UPDATE'
      AND actor='journal-operator' AND origin='mobile' AND NOT (before_row ? 'password' OR after_row ? 'password')
      AND after_row->'permissions' = '["sales","customers"]'::jsonb
  ), 'Missing staff journal entry';
END $$;

-- A regular authenticated request must use its session identity, ignoring custom headers.
SET LOCAL zone.actor = '';
SET LOCAL zone.origin = '';
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000007","role":"authenticated"}';
INSERT INTO public."Category"(id,name) VALUES ('journal-category','Journal test category');
RESET ROLE;
DO $$
BEGIN
  ASSERT EXISTS (
    SELECT 1 FROM zone_internal.changes WHERE entity='Category' AND ref='journal-category'
      AND actor='00000000-0000-4000-8000-000000000007' AND origin IS NULL
  ), 'Untrusted headers affected the journal actor';
END $$;
ROLLBACK;
