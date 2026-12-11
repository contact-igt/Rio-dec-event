BEGIN;
ALTER TABLE public.competition_workflow
  ADD COLUMN demo_access_until timestamptz,
  ADD COLUMN winner_count integer CHECK (winner_count BETWEEN 1 AND 20),
  ADD CHECK (demo_access_until IS NULL OR ends_at <= demo_access_until);
COMMIT;
