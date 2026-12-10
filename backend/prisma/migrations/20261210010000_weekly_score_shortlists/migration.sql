BEGIN;

CREATE TABLE public.weekly_score_revisions (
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

CREATE TABLE public.scored_shortlist_versions (
  round_id uuid NOT NULL REFERENCES public.competition_workflow_rounds(round_id) ON DELETE RESTRICT,
  version integer NOT NULL CHECK (version > 0),
  approved_version integer,
  state text NOT NULL CHECK (state IN ('REVIEW','APPROVED','PUBLISHED')),
  entries jsonb NOT NULL CHECK (jsonb_typeof(entries) = 'array'),
  recorded_by text NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (round_id,version)
);

-- Application roles can append versions, while legacy rows and publication snapshots remain untouched.
REVOKE ALL ON public.weekly_score_revisions,public.scored_shortlist_versions FROM PUBLIC;
COMMIT;
