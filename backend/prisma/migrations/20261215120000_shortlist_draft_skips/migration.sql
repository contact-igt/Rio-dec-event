ALTER TABLE public.scored_shortlist_versions
  ADD COLUMN skipped_participants text[] NOT NULL DEFAULT '{}';
