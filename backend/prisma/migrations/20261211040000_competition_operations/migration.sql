BEGIN;
CREATE UNIQUE INDEX rounds_legacy_number_key ON public.rounds(number) WHERE competition_id IS NULL;
CREATE UNIQUE INDEX rounds_owned_number_key ON public.rounds(competition_id,number) WHERE competition_id IS NOT NULL;
ALTER TABLE public.rounds DROP CONSTRAINT rounds_number_key;

CREATE TABLE public.competition_final_reviews (
  competition_id uuid NOT NULL REFERENCES public.competitions(id),
  version integer NOT NULL CHECK (version>0),
  state text NOT NULL CHECK (state IN ('DRAFT','APPROVED','PUBLISHED')),
  winners jsonb NOT NULL CHECK (jsonb_typeof(winners)='array'),
  resolution text NOT NULL,
  recorded_by text NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (competition_id,version)
);

CREATE TABLE public.competition_sponsors (
  id uuid PRIMARY KEY,
  competition_id uuid NOT NULL REFERENCES public.competitions(id),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
  website text,
  position integer NOT NULL CHECK (position BETWEEN 1 AND 1000),
  visible boolean NOT NULL DEFAULT false,
  logo_type text CHECK (logo_type IN ('image/png','image/jpeg','image/webp')),
  logo bytea CHECK (octet_length(logo) <= 262144),
  CHECK ((logo IS NULL) = (logo_type IS NULL)),
  CHECK (NOT visible OR logo IS NOT NULL)
);
CREATE INDEX competition_sponsors_order_idx ON public.competition_sponsors(competition_id,position,id);

CREATE TABLE public.competition_score_corrections (
  submission_id uuid NOT NULL REFERENCES public.submissions(id),
  judge_id uuid NOT NULL REFERENCES public.judges(id),
  base_version integer NOT NULL CHECK (base_version>=0),
  marks jsonb NOT NULL,
  total numeric(5,2) NOT NULL CHECK (total BETWEEN 0 AND 100),
  comments text NOT NULL,
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 10 AND 1000),
  approved_by text,
  approved_at timestamptz,
  PRIMARY KEY (submission_id,judge_id,base_version)
);
CREATE UNIQUE INDEX competition_score_corrections_pending_idx
  ON public.competition_score_corrections(submission_id) WHERE approved_at IS NULL;
COMMIT;
