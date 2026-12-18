ALTER TABLE public.competitions ADD COLUMN instagram_verification_required boolean NOT NULL DEFAULT false;
ALTER TABLE public.competitions ALTER COLUMN instagram_verification_required SET DEFAULT true;

ALTER TABLE public.participants
  ADD COLUMN instagram_profile_url text,
  ADD COLUMN instagram_username text,
  ADD COLUMN instagram_status text NOT NULL DEFAULT 'PENDING',
  ADD COLUMN instagram_reviewed_by text,
  ADD COLUMN instagram_reviewed_at timestamptz(3),
  ADD COLUMN instagram_notes text,
  ADD CONSTRAINT participant_instagram_status_check CHECK (instagram_status IN ('PENDING','VERIFIED','NOT_FOLLOWING')),
  ADD CONSTRAINT participant_instagram_profile_check CHECK (
    (instagram_profile_url IS NULL AND instagram_username IS NULL)
    OR (instagram_profile_url IS NOT NULL AND instagram_username IS NOT NULL AND
      instagram_profile_url = 'https://www.instagram.com/' || instagram_username || '/')
  ),
  ADD CONSTRAINT participant_instagram_verified_check CHECK (
    instagram_status <> 'VERIFIED' OR
      (instagram_profile_url IS NOT NULL AND instagram_confirmed_at IS NOT NULL
       AND instagram_reviewed_by IS NOT NULL AND instagram_reviewed_at IS NOT NULL)
  );

CREATE TABLE public.instagram_verification_history (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  competition_id uuid NOT NULL REFERENCES public.competitions(id) ON DELETE CASCADE,
  participant_id uuid NOT NULL,
  status text NOT NULL CHECK (status IN ('PENDING','VERIFIED','NOT_FOLLOWING')),
  profile_url text,
  reviewed_by text NOT NULL,
  reviewed_at timestamptz(3) NOT NULL,
  notes text,
  FOREIGN KEY (competition_id, participant_id) REFERENCES public.participants(competition_scope,id) ON DELETE CASCADE
);
CREATE INDEX instagram_verification_history_lookup
  ON public.instagram_verification_history(competition_id, participant_id, id DESC);

ALTER TABLE public.scored_shortlist_versions ADD COLUMN automatic boolean NOT NULL DEFAULT false;
