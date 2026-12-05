GRANT CONNECT ON DATABASE rio_kolam TO rio_judging_writer;
GRANT USAGE ON SCHEMA public TO rio_judging_writer;
GRANT SELECT (id, public_id) ON public.participants TO rio_judging_writer;
GRANT SELECT (id, number) ON public.rounds TO rio_judging_writer;
GRANT SELECT (id, public_id, participant_id, round_id, slot, status) ON public.submissions TO rio_judging_writer;

GRANT SELECT, INSERT ON public.judges TO rio_judging_writer;
GRANT UPDATE (active, salt, password_hash, session_version, updated_at) ON public.judges TO rio_judging_writer;
GRANT SELECT, INSERT ON public.judging_weeks TO rio_judging_writer;
GRANT UPDATE (locked_at) ON public.judging_weeks TO rio_judging_writer;
GRANT SELECT, INSERT, DELETE ON public.judging_assignments TO rio_judging_writer;
GRANT SELECT, INSERT ON public.judge_scores TO rio_judging_writer;
GRANT UPDATE (marks, total, comments, version, finalized_at, updated_at) ON public.judge_scores TO rio_judging_writer;
GRANT INSERT ON public.judge_score_revisions TO rio_judging_writer;
GRANT SELECT (score_id, version) ON public.judge_score_revisions TO rio_judging_writer;
