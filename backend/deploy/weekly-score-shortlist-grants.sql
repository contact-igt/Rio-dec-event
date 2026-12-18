BEGIN;
DO $$ BEGIN
  IF current_database() <> 'rio_kolam_client_demo' THEN RAISE EXCEPTION 'Client demo database required'; END IF;
END $$;
GRANT SELECT,INSERT ON public.weekly_score_revisions,public.scored_shortlist_versions TO rio_judging_writer;
GRANT SELECT ON public.weekly_score_revisions,public.scored_shortlist_versions TO rio_admin_live_reader;
GRANT SELECT ON public.scored_shortlist_versions TO rio_demo_photo_writer;
GRANT SELECT (name) ON public.participants TO rio_judging_writer;
COMMIT;
