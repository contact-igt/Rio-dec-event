BEGIN;

GRANT SELECT (sha256, perceptual_hash, filename_hash), UPDATE (filename_hash)
    ON public.submission_images TO rio_demo_photo_writer;
GRANT SELECT (photo_check_status), UPDATE (photo_check_status) ON public.submissions TO rio_demo_photo_writer;
GRANT SELECT, INSERT, UPDATE ON public.photo_matches TO rio_demo_photo_writer;
GRANT EXECUTE ON FUNCTION public.check_submission_photos(uuid) TO rio_demo_photo_writer;

GRANT SELECT (photo_check_status) ON public.submissions TO rio_admin_live_reader;
GRANT SELECT ON public.photo_matches TO rio_admin_live_reader;

REVOKE INSERT, UPDATE ON public.published_score_amendments FROM rio_judging_writer;
REVOKE UPDATE (approved_by, approved_at) ON public.published_score_amendments FROM rio_judging_writer;
REVOKE INSERT ON public.published_score_correction_requests FROM rio_judging_writer;

COMMIT;
