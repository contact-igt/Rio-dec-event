BEGIN;

ALTER TABLE public.participants
  ADD COLUMN instagram_confirmed_at timestamptz(3),
  ADD COLUMN photo_usage_consent boolean,
  ADD COLUMN photo_usage_recorded_at timestamptz(3),
  ADD CHECK ((photo_usage_consent IS NULL) = (photo_usage_recorded_at IS NULL));

CREATE TABLE public.competition_workflow (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  final_opens_at timestamptz NOT NULL,
  final_closes_at timestamptz NOT NULL,
  results_at timestamptz NOT NULL,
  prizes jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(prizes)='array'),
  sponsors jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(sponsors)='array'),
  CHECK (starts_at < final_opens_at AND final_opens_at < final_closes_at
    AND final_closes_at <= results_at AND results_at <= ends_at)
);

CREATE TABLE public.competition_workflow_rounds (
  round_id uuid PRIMARY KEY REFERENCES public.rounds(id) ON DELETE RESTRICT,
  shortlist_limit integer NOT NULL CHECK (shortlist_limit > 0),
  publish_after timestamptz NOT NULL
);

CREATE UNIQUE INDEX workflow_entry_identity ON public.submissions(id,round_id,participant_id);
CREATE TABLE public.shortlist_reviews (
  submission_id uuid PRIMARY KEY,
  round_id uuid NOT NULL REFERENCES public.competition_workflow_rounds(round_id) ON DELETE RESTRICT,
  participant_id uuid NOT NULL,
  shortlisted boolean NOT NULL,
  reviewed_by uuid NOT NULL REFERENCES public.judges(id) ON DELETE RESTRICT,
  reviewed_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (submission_id,round_id,participant_id) REFERENCES public.submissions(id,round_id,participant_id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX shortlist_one_per_week ON public.shortlist_reviews(round_id,participant_id) WHERE shortlisted;

CREATE TABLE public.shortlist_publications (
  round_id uuid PRIMARY KEY REFERENCES public.competition_workflow_rounds(round_id) ON DELETE RESTRICT,
  entries jsonb NOT NULL CHECK (jsonb_typeof(entries)='array'),
  published_at timestamptz NOT NULL DEFAULT now(),
  published_by text NOT NULL
);

CREATE TABLE public.final_judge_scores (
  submission_id uuid NOT NULL REFERENCES public.submissions(id) ON DELETE RESTRICT,
  judge_id uuid NOT NULL REFERENCES public.judges(id) ON DELETE RESTRICT,
  version integer NOT NULL CHECK (version > 0),
  marks jsonb NOT NULL,
  total numeric(5,2) NOT NULL CHECK (total BETWEEN 0 AND 100),
  comments text NOT NULL,
  finalized boolean NOT NULL,
  reason text,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (submission_id,judge_id,version)
);

CREATE TABLE public.final_result_versions (
  version integer PRIMARY KEY CHECK (version > 0),
  state text NOT NULL CHECK (state IN ('DRAFT','APPROVED','PUBLISHED')),
  winners jsonb NOT NULL CHECK (jsonb_typeof(winners)='array'),
  resolution text NOT NULL,
  recorded_by text NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE FUNCTION public.guard_shortlist_review() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('rio-client-workflow',0));
  IF EXISTS(SELECT FROM public.shortlist_publications WHERE round_id=NEW.round_id) THEN
    RAISE EXCEPTION 'Shortlist already published' USING ERRCODE='check_violation';
  END IF;
  IF NEW.shortlisted AND (SELECT count(*) FROM public.shortlist_reviews
      WHERE round_id=NEW.round_id AND shortlisted AND submission_id<>NEW.submission_id)
      >= (SELECT shortlist_limit FROM public.competition_workflow_rounds WHERE round_id=NEW.round_id) THEN
    RAISE EXCEPTION 'Shortlist limit reached' USING ERRCODE='check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER shortlist_review_limits BEFORE INSERT OR UPDATE ON public.shortlist_reviews
  FOR EACH ROW EXECUTE FUNCTION public.guard_shortlist_review();

COMMIT;
