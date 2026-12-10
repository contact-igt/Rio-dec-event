BEGIN;

DO $$
BEGIN
  IF current_database() <> 'rio_kolam_client_demo' THEN RAISE EXCEPTION 'Client demo database required'; END IF;
END;
$$;

GRANT SELECT (instagram_confirmed_at,photo_usage_consent,photo_usage_recorded_at) ON public.participants TO rio_admin_live_reader;
GRANT SELECT (instagram_confirmed_at,photo_usage_recorded_at),
  INSERT (instagram_confirmed_at,photo_usage_consent,photo_usage_recorded_at),
  UPDATE (address,instagram_confirmed_at,photo_usage_consent,photo_usage_recorded_at,updated_at)
  ON public.participants TO rio_demo_photo_writer;
GRANT SELECT ON public.competition_workflow,public.competition_workflow_rounds,public.shortlist_reviews,
  public.shortlist_publications,public.final_result_versions TO rio_admin_live_reader,rio_demo_photo_writer;
GRANT SELECT,INSERT,UPDATE ON public.competition_workflow,public.competition_workflow_rounds,public.shortlist_reviews TO rio_judging_writer;
GRANT SELECT,INSERT ON public.shortlist_publications,public.final_judge_scores,public.final_result_versions TO rio_judging_writer;
GRANT SELECT (public_id,slot,status,round_id,participant_id) ON public.submissions TO rio_judging_writer;
GRANT SELECT (public_id) ON public.participants TO rio_judging_writer;
GRANT SELECT (status,opens_at,closes_at), UPDATE (opens_at,closes_at,status) ON public.rounds TO rio_judging_writer;

COMMIT;
