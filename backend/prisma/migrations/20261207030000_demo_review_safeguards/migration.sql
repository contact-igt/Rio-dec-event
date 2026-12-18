BEGIN;

CREATE TABLE public.judge_reassignments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    round_id uuid NOT NULL REFERENCES public.rounds(id) ON DELETE RESTRICT,
    previous_judge_id uuid NOT NULL REFERENCES public.judges(id) ON DELETE RESTRICT,
    replacement_judge_id uuid NOT NULL REFERENCES public.judges(id) ON DELETE RESTRICT,
    assigned_by text NOT NULL,
    reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 10 AND 1000),
    assigned_at timestamptz NOT NULL DEFAULT now(),
    CHECK (previous_judge_id <> replacement_judge_id)
);

ALTER TABLE public.submission_images
    ADD COLUMN sha256 text CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    ADD COLUMN perceptual_hash text CHECK (perceptual_hash ~ '^[0-9a-f]{16}$');
UPDATE public.submission_images SET sha256 = substring(object_key FROM '-([0-9a-f]{64})\.(?:jpg|png)$')
WHERE object_key ~ '^private-photo-tests/';
CREATE INDEX submission_images_sha256_idx ON public.submission_images(sha256);
CREATE INDEX returning_code_requests_recent_idx ON public.returning_code_requests(participant_id, requested_at DESC);

CREATE TABLE public.published_score_amendments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    round_id uuid NOT NULL REFERENCES public.rounds(id) ON DELETE RESTRICT,
    score_id uuid NOT NULL REFERENCES public.judge_scores(id) ON DELETE RESTRICT,
    proposed_by text NOT NULL,
    proposed_at timestamptz NOT NULL DEFAULT now(),
    reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 10 AND 1000),
    marks jsonb NOT NULL,
    total numeric(5,2) NOT NULL CHECK (total BETWEEN 0 AND 100),
    approved_by text,
    approved_at timestamptz,
    CHECK ((approved_by IS NULL) = (approved_at IS NULL))
);
CREATE UNIQUE INDEX published_score_amendments_pending_idx ON public.published_score_amendments(score_id)
    WHERE approved_at IS NULL;
CREATE INDEX published_score_amendments_round_idx ON public.published_score_amendments(round_id);

CREATE FUNCTION public.protect_approved_score_amendment() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    IF OLD.approved_at IS NOT NULL THEN
        RAISE EXCEPTION 'Approved score amendments are immutable' USING ERRCODE='check_violation';
    END IF;
    IF TG_OP='DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER approved_score_amendments_immutable BEFORE UPDATE OR DELETE ON public.published_score_amendments
    FOR EACH ROW EXECUTE FUNCTION public.protect_approved_score_amendment();

CREATE TABLE public.weekly_publication_amendments (
    round_id uuid NOT NULL REFERENCES public.rounds(id) ON DELETE RESTRICT,
    version integer NOT NULL CHECK (version>0),
    state text NOT NULL CHECK (state IN ('DRAFT','APPROVED','PUBLISHED','SUPERSEDED')),
    winners jsonb NOT NULL CHECK (jsonb_typeof(winners)='array'),
    resolution text NOT NULL,
    approved_by text,
    published_at timestamptz,
    PRIMARY KEY (round_id,version),
    CHECK ((state='PUBLISHED') = (published_at IS NOT NULL))
);
CREATE UNIQUE INDEX weekly_publication_amendments_pending_idx ON public.weekly_publication_amendments(round_id)
    WHERE state IN ('DRAFT','APPROVED');

CREATE TRIGGER weekly_publication_amendments_immutable BEFORE UPDATE OR DELETE ON public.weekly_publication_amendments
    FOR EACH ROW EXECUTE FUNCTION public.protect_weekly_publication();

CREATE OR REPLACE VIEW public.published_weekly_results AS
    SELECT r.number AS week,p.round_id,coalesce(a.winners,p.winners) AS winners,
      coalesce(a.published_at,p.published_at)::timestamptz(3) AS published_at
    FROM public.weekly_publications p JOIN public.rounds r ON r.id=p.round_id
    LEFT JOIN LATERAL (SELECT w.winners,w.published_at FROM public.weekly_publication_amendments w
      WHERE w.round_id=p.round_id AND w.state='PUBLISHED' ORDER BY w.version DESC LIMIT 1) a ON true
    WHERE p.state='PUBLISHED';

COMMIT;
