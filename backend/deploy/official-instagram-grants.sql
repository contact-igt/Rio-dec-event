BEGIN;
DO $$ BEGIN
  IF current_database() <> 'rio_kolam' THEN RAISE EXCEPTION 'Official database required'; END IF;
END $$;
GRANT SELECT (instagram_verification_required) ON public.competitions
  TO rio_official_admin_reader, rio_official_photo_writer, rio_official_judging_writer;
GRANT INSERT (instagram_profile_url, instagram_username) ON public.participants TO rio_official_photo_writer;
GRANT SELECT (instagram_profile_url, instagram_username, instagram_status, instagram_reviewed_by, instagram_reviewed_at, instagram_notes)
  ON public.participants TO rio_official_admin_reader, rio_official_judging_writer;
GRANT SELECT (email, instagram_confirmed_at) ON public.participants TO rio_official_judging_writer;
GRANT UPDATE (instagram_profile_url, instagram_username, instagram_status, instagram_reviewed_by, instagram_reviewed_at, instagram_notes, updated_at)
  ON public.participants TO rio_official_judging_writer;
GRANT SELECT, INSERT ON public.instagram_verification_history TO rio_official_judging_writer;
COMMIT;
