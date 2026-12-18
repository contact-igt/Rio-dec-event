BEGIN;
DO $$
BEGIN
  IF current_database() <> 'rio_kolam_client_demo' THEN RAISE EXCEPTION 'Client demo database required'; END IF;
END;
$$;
GRANT SELECT (id, status, starts_at, ends_at) ON public.competitions TO rio_demo_photo_writer;
GRANT SELECT (competition_id, number, opens_at, closes_at) ON public.competition_round_settings TO rio_demo_photo_writer;
GRANT SELECT (competition_id) ON public.rounds TO rio_demo_photo_writer;
GRANT SELECT (competition_id), INSERT (competition_id) ON public.participants, public.submissions TO rio_demo_photo_writer;
GRANT SELECT (prize_title) ON public.competition_final_awards TO rio_demo_photo_writer;
COMMIT;
