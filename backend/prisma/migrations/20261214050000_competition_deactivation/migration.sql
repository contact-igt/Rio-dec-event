BEGIN;
SET LOCAL lock_timeout = '3s';
ALTER TABLE public.competitions DROP CONSTRAINT competitions_status_check;
ALTER TABLE public.competitions ADD CONSTRAINT competitions_status_check
  CHECK (status IN ('DRAFT','ACTIVE','PAUSED','DEACTIVATED','COMPLETED','ARCHIVED'));
COMMIT;
