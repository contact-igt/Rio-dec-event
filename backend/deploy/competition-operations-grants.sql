BEGIN;
DO $$ BEGIN
  IF current_database() <> 'rio_kolam_client_demo' THEN RAISE EXCEPTION 'Client demo database required'; END IF;
END $$;
GRANT UPDATE (status) ON public.competitions TO rio_judging_writer;
GRANT SELECT (competition_id), INSERT (id, competition_id, number, opens_at, closes_at, updated_at)
  ON public.rounds TO rio_judging_writer;
GRANT SELECT, INSERT ON public.competition_final_reviews, public.competition_final_publications, public.competition_final_awards
  TO rio_judging_writer;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.competition_sponsors TO rio_judging_writer;
GRANT SELECT, INSERT ON public.competition_score_corrections TO rio_judging_writer;
GRANT UPDATE (approved_by,approved_at) ON public.competition_score_corrections TO rio_judging_writer;
GRANT SELECT (competition_id,submitted_at) ON public.submissions TO rio_judging_writer;
GRANT UPDATE (updated_at) ON public.rounds TO rio_judging_writer;
GRANT SELECT ON public.competition_prize_settings,public.competition_round_settings,public.competition_sponsors TO rio_admin_live_reader;
GRANT SELECT (id,name,status,starts_at,ends_at,final_opens_at,final_closes_at,results_at,winner_count,gift_hamper,updated_at)
  ON public.competitions TO rio_admin_live_reader;
COMMIT;
