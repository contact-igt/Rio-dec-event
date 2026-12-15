BEGIN;
GRANT SELECT (round_id, previous_judge_id, replacement_judge_id, reason, assigned_at)
  ON TABLE public.judge_reassignments TO rio_official_judging_writer;
COMMIT;
