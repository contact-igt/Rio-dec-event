BEGIN;

-- NULL identifies records still served by the existing single-competition workflow.
-- The generated key makes foreign keys enforce that boundary for legacy rows too.
ALTER TABLE public.competitions
  ADD CONSTRAINT competitions_nonreserved_id CHECK (id <> '00000000-0000-0000-0000-000000000000');

ALTER TABLE public.participants
  ADD COLUMN competition_id uuid REFERENCES public.competitions(id) ON DELETE RESTRICT,
  ADD COLUMN competition_scope uuid GENERATED ALWAYS AS (coalesce(competition_id, '00000000-0000-0000-0000-000000000000'::uuid)) STORED NOT NULL,
  ADD CONSTRAINT participants_competition_identity UNIQUE (competition_scope, id);

ALTER TABLE public.rounds
  ADD COLUMN competition_id uuid REFERENCES public.competitions(id) ON DELETE RESTRICT,
  ADD COLUMN competition_scope uuid GENERATED ALWAYS AS (coalesce(competition_id, '00000000-0000-0000-0000-000000000000'::uuid)) STORED NOT NULL,
  ADD CONSTRAINT rounds_competition_identity UNIQUE (competition_scope, id),
  ADD CONSTRAINT rounds_competition_settings_fkey FOREIGN KEY (competition_id, number)
    REFERENCES public.competition_round_settings(competition_id, number) ON DELETE RESTRICT;

ALTER TABLE public.submissions
  ADD COLUMN competition_id uuid REFERENCES public.competitions(id) ON DELETE RESTRICT,
  ADD COLUMN competition_scope uuid GENERATED ALWAYS AS (coalesce(competition_id, '00000000-0000-0000-0000-000000000000'::uuid)) STORED NOT NULL,
  ADD CONSTRAINT submissions_competition_participant_fkey FOREIGN KEY (competition_scope, participant_id)
    REFERENCES public.participants(competition_scope, id) DEFERRABLE INITIALLY IMMEDIATE,
  ADD CONSTRAINT submissions_competition_round_fkey FOREIGN KEY (competition_scope, round_id)
    REFERENCES public.rounds(competition_scope, id) DEFERRABLE INITIALLY IMMEDIATE,
  ADD CONSTRAINT submissions_competition_identity UNIQUE (competition_id, id, participant_id, status);

CREATE INDEX participants_competition_created_idx ON public.participants (competition_id, created_at DESC, id DESC);
CREATE INDEX rounds_competition_number_idx ON public.rounds (competition_id, number);
CREATE INDEX submissions_competition_submitted_idx ON public.submissions (competition_id, submitted_at DESC, id DESC)
  WHERE status = 'SUBMITTED';

-- Retain the legacy version stream. Owned awards reference finalized publication versions and concrete submissions.
CREATE TABLE public.competition_final_publications (
  competition_id uuid NOT NULL REFERENCES public.competitions(id) ON DELETE RESTRICT,
  version integer NOT NULL CHECK (version > 0),
  published_at timestamptz NOT NULL DEFAULT now(),
  published_by text NOT NULL CHECK (length(btrim(published_by)) > 0),
  competition_name text NOT NULL CHECK (length(btrim(competition_name)) BETWEEN 1 AND 120),
  PRIMARY KEY (competition_id, version)
);

CREATE TABLE public.competition_final_awards (
  competition_id uuid NOT NULL,
  publication_version integer NOT NULL,
  position integer NOT NULL CHECK (position BETWEEN 1 AND 20),
  participant_id uuid NOT NULL,
  submission_id uuid NOT NULL,
  submission_status "SubmissionStatus" GENERATED ALWAYS AS ('SUBMITTED'::"SubmissionStatus") STORED,
  prize_title text,
  prize_details text,
  PRIMARY KEY (competition_id, publication_version, position),
  CONSTRAINT competition_final_awards_unique_participant UNIQUE (competition_id, publication_version, participant_id),
  FOREIGN KEY (competition_id, publication_version)
    REFERENCES public.competition_final_publications(competition_id, version) ON DELETE RESTRICT,
  FOREIGN KEY (competition_id, submission_id, participant_id, submission_status)
    REFERENCES public.submissions(competition_id, id, participant_id, status) ON DELETE RESTRICT
);

COMMIT;
