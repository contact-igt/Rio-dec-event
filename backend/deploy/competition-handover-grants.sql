BEGIN;
DO $$ BEGIN
  IF current_database() <> 'rio_kolam_client_demo' THEN RAISE EXCEPTION 'Client demo database required'; END IF;
END $$;
GRANT SELECT (competition_id,whatsapp) ON public.participants TO rio_judging_writer;
GRANT UPDATE (deleted_at) ON public.competitions TO rio_judging_writer;
GRANT SELECT (deleted_at) ON public.competitions TO rio_admin_live_reader;
COMMIT;
