BEGIN;
GRANT SELECT ON public.competitions, public.competition_round_settings, public.competition_prize_settings TO rio_judging_writer;
GRANT INSERT (id, name, starts_at, ends_at, final_opens_at, final_closes_at, results_at, winner_count, gift_hamper)
  ON public.competitions TO rio_judging_writer;
GRANT UPDATE (name, starts_at, ends_at, final_opens_at, final_closes_at, results_at, winner_count, gift_hamper, revision, updated_at)
  ON public.competitions TO rio_judging_writer;
GRANT INSERT, UPDATE, DELETE ON public.competition_round_settings, public.competition_prize_settings TO rio_judging_writer;
COMMIT;
