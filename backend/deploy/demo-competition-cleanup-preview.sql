\set ON_ERROR_STOP on
BEGIN READ ONLY;

SELECT current_database() = 'rio_kolam_client_demo' AS demo_database \gset
\if :demo_database
\else
  \echo 'Refusing inventory outside the isolated demo database.'
  \quit
\endif

SELECT count(*)=1 AS target_found FROM public.competitions
WHERE id=:'competition_id'::uuid AND name=:'approved_name'
  AND status IN ('DRAFT','COMPLETED','ARCHIVED') \gset
\if :target_found
WITH target AS (SELECT :'competition_id'::uuid AS id),
participants AS (SELECT p.id FROM public.participants p JOIN target t ON t.id=p.competition_id),
rounds AS (SELECT r.id FROM public.rounds r JOIN target t ON t.id=r.competition_id),
submissions AS (SELECT s.id FROM public.submissions s JOIN target t ON t.id=s.competition_id),
images AS (SELECT i.id,i.object_key FROM public.submission_images i JOIN submissions s ON s.id=i.submission_id)
SELECT
  (SELECT count(*) FROM participants) AS participants,
  (SELECT count(*) FROM rounds) AS rounds,
  (SELECT count(*) FROM submissions) AS submissions,
  (SELECT count(*) FROM images) AS photos,
  (SELECT count(*) FROM public.returning_code_requests WHERE participant_id IN (SELECT id FROM participants)) AS recovery_requests,
  (SELECT count(*) FROM public.returning_code_replacements WHERE participant_id IN (SELECT id FROM participants)) AS replacement_verifiers,
  (SELECT count(*) FROM public.judging_assignments WHERE round_id IN (SELECT id FROM rounds)) AS judging_assignments,
  (SELECT count(*) FROM public.judge_scores WHERE submission_id IN (SELECT id FROM submissions)) AS legacy_scores,
  (SELECT count(*) FROM public.judge_score_revisions revisions JOIN public.judge_scores score ON score.id=revisions.score_id WHERE score.submission_id IN (SELECT id FROM submissions)) AS legacy_revisions,
  (SELECT count(*) FROM public.weekly_score_revisions WHERE submission_id IN (SELECT id FROM submissions)) AS weekly_revisions,
  (SELECT count(*) FROM public.final_judge_scores WHERE submission_id IN (SELECT id FROM submissions)) AS final_scores,
  (SELECT count(*) FROM public.competition_score_corrections WHERE submission_id IN (SELECT id FROM submissions)) AS competition_score_corrections,
  (SELECT count(*) FROM public.published_score_correction_requests WHERE round_id IN (SELECT id FROM rounds)) AS legacy_correction_requests,
  (SELECT count(*) FROM public.photo_matches WHERE first_image_id IN (SELECT id FROM images)
    OR second_image_id IN (SELECT id FROM images)) AS duplicate_photo_review_pairs,
  (SELECT count(*) FROM public.scored_shortlist_versions WHERE round_id IN (SELECT id FROM rounds)) AS shortlist_versions,
  (SELECT count(*) FROM public.competition_final_reviews WHERE competition_id=(SELECT id FROM target)) AS final_reviews,
  (SELECT count(*) FROM public.competition_final_publications WHERE competition_id=(SELECT id FROM target)) AS final_publications,
  (SELECT count(*) FROM public.competition_final_awards WHERE competition_id=(SELECT id FROM target)) AS winner_certificate_entitlements,
  (SELECT count(*) FROM public.competition_sponsors WHERE competition_id=(SELECT id FROM target)) AS sponsors,
  (SELECT count(*) FROM images i WHERE EXISTS (SELECT FROM public.submission_images other
    WHERE other.object_key=i.object_key AND other.id NOT IN (SELECT id FROM images))) AS photos_referenced_outside_target;
\else
  \echo 'No eligible competition matched the explicitly approved ID and name.'
\endif

ROLLBACK;
