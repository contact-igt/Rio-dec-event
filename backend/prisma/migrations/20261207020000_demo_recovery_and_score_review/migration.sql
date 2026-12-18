BEGIN;

CREATE TABLE public.returning_code_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    participant_id uuid NOT NULL REFERENCES public.participants(id) ON DELETE RESTRICT,
    requested_at timestamptz NOT NULL DEFAULT now(),
    resolved_at timestamptz,
    resolved_by text,
    verification_note text,
    CHECK ((resolved_at IS NULL) = (resolved_by IS NULL AND verification_note IS NULL))
);
CREATE UNIQUE INDEX returning_code_one_pending ON public.returning_code_requests(participant_id)
    WHERE resolved_at IS NULL;

CREATE TABLE public.returning_code_replacements (
    participant_id uuid PRIMARY KEY REFERENCES public.participants(id) ON DELETE RESTRICT,
    code_hash bytea NOT NULL CHECK (octet_length(code_hash)=32)
);

ALTER TABLE public.judge_score_revisions ADD COLUMN reason text
    CHECK (reason IS NULL OR char_length(btrim(reason)) BETWEEN 10 AND 1000);

CREATE TABLE public.published_score_correction_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    round_id uuid NOT NULL REFERENCES public.rounds(id) ON DELETE RESTRICT,
    score_id uuid NOT NULL REFERENCES public.judge_scores(id) ON DELETE RESTRICT,
    score_version integer NOT NULL CHECK (score_version>0),
    requested_by text NOT NULL,
    reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 10 AND 1000),
    requested_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(score_id,score_version)
);

CREATE OR REPLACE FUNCTION public.protect_finalized_judge_score() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    IF OLD.finalized_at IS NOT NULL THEN
        IF TG_OP = 'UPDATE' AND NEW.version=OLD.version+1 AND NEW.finalized_at IS NOT NULL
           AND NEW.id=OLD.id AND NEW.submission_id=OLD.submission_id AND NEW.judge_id=OLD.judge_id
           AND EXISTS (SELECT FROM public.judge_score_revisions v WHERE v.score_id=OLD.id
               AND v.version=NEW.version AND v.reason IS NOT NULL AND v.finalized
               AND v.marks=NEW.marks AND v.total=NEW.total AND v.comments=NEW.comments)
           AND NOT EXISTS (SELECT FROM public.submissions s JOIN public.weekly_publications p ON p.round_id=s.round_id
               WHERE s.id=OLD.submission_id AND p.state IN ('APPROVED','PUBLISHED'))
        THEN RETURN NEW; END IF;
        RAISE EXCEPTION 'Finalized score requires a recorded pre-publication revision' USING ERRCODE='check_violation';
    END IF;
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
END;
$$;

COMMIT;
