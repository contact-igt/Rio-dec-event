BEGIN;

ALTER TABLE public.judge_scores
    ALTER COLUMN total TYPE NUMERIC(5,2);
ALTER TABLE public.judge_score_revisions
    ALTER COLUMN total TYPE NUMERIC(5,2);

COMMIT;
