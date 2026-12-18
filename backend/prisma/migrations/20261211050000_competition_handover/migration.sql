BEGIN;
ALTER TABLE public.competitions DROP CONSTRAINT competitions_status_check;
ALTER TABLE public.competitions ADD CONSTRAINT competitions_status_check
  CHECK (status IN ('DRAFT','ACTIVE','PAUSED','COMPLETED','ARCHIVED'));
ALTER TABLE public.competitions ADD COLUMN deleted_at timestamptz;
DROP INDEX public.competitions_one_active_idx;
CREATE UNIQUE INDEX competitions_one_active_idx ON public.competitions ((true)) WHERE status IN ('ACTIVE','PAUSED');
ALTER TABLE public.competition_sponsors ADD COLUMN logo_object_key text UNIQUE;
ALTER TABLE public.competition_sponsors DROP CONSTRAINT competition_sponsors_check1;
ALTER TABLE public.competition_sponsors ADD CONSTRAINT competition_sponsors_visible_logo
  CHECK (NOT visible OR logo IS NOT NULL OR logo_object_key IS NOT NULL);
COMMIT;
