BEGIN;

CREATE TABLE public.judges (
    id uuid PRIMARY KEY, name text NOT NULL, email text NOT NULL UNIQUE,
    salt text NOT NULL, password_hash text NOT NULL, active boolean NOT NULL DEFAULT true,
    session_version integer NOT NULL DEFAULT 1,
    created_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at timestamptz(3) NOT NULL,
    CHECK (email = lower(email) AND session_version > 0)
);
CREATE TABLE public.judging_weeks (
    round_id uuid PRIMARY KEY REFERENCES public.rounds(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    locked_at timestamptz(3)
);
CREATE TABLE public.judging_assignments (
    round_id uuid NOT NULL REFERENCES public.judging_weeks(round_id) ON DELETE RESTRICT ON UPDATE CASCADE,
    judge_id uuid NOT NULL REFERENCES public.judges(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    PRIMARY KEY (round_id, judge_id)
);
CREATE INDEX judging_assignments_judge_id_idx ON public.judging_assignments(judge_id);
CREATE TABLE public.judge_scores (
    id uuid PRIMARY KEY, submission_id uuid NOT NULL REFERENCES public.submissions(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    judge_id uuid NOT NULL REFERENCES public.judges(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    marks jsonb NOT NULL, total integer NOT NULL CHECK (total BETWEEN 0 AND 100),
    comments text NOT NULL, version integer NOT NULL CHECK (version > 0),
    finalized_at timestamptz(3), updated_at timestamptz(3) NOT NULL,
    UNIQUE (submission_id, judge_id)
);
CREATE INDEX judge_scores_judge_id_finalized_at_idx ON public.judge_scores(judge_id, finalized_at);
CREATE TABLE public.judge_score_revisions (
    score_id uuid NOT NULL REFERENCES public.judge_scores(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    version integer NOT NULL CHECK (version > 0), marks jsonb NOT NULL,
    total integer NOT NULL CHECK (total BETWEEN 0 AND 100), comments text NOT NULL,
    finalized boolean NOT NULL, recorded_at timestamptz(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (score_id, version)
);

CREATE FUNCTION public.protect_finalized_judge_score() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    IF OLD.finalized_at IS NOT NULL THEN
        RAISE EXCEPTION 'Finalized judge scores cannot change' USING ERRCODE = 'check_violation';
    END IF;
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER judge_scores_finalized_immutable BEFORE UPDATE OR DELETE ON public.judge_scores
    FOR EACH ROW EXECUTE FUNCTION public.protect_finalized_judge_score();

COMMIT;
