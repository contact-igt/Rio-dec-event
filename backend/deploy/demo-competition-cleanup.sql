\set ON_ERROR_STOP on
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '45s';

CREATE TEMP TABLE cleanup_scope ON COMMIT DROP AS
SELECT :'scope'::text AS scope, :'expected_name'::text AS name,
  :'approved' = 'DELETE VERIFIED DEMO DATA' AS approved,
  :'recovery_point'::timestamptz AS recovery_point, :'expected_participants'::int AS participants,
  :'expected_submissions'::int AS submissions, :'expected_objects'::int AS objects,
  :'legacy_round_ids'::uuid[] AS legacy_rounds;

DO $$
BEGIN
  IF current_database() <> 'rio_kolam_client_demo' OR NOT EXISTS (
    SELECT FROM cleanup_scope WHERE approved AND recovery_point > clock_timestamp() - interval '20 minutes'
      AND recovery_point <= clock_timestamp()
  ) THEN
    RAISE EXCEPTION 'Explicit demo approval and a fresh recovery point are required';
  END IF;
END $$;

SELECT pg_advisory_xact_lock(hashtextextended('rio-client-workflow',0));

CREATE TEMP TABLE cleanup_competitions ON COMMIT DROP AS
SELECT c.id FROM public.competitions c JOIN cleanup_scope a ON c.id::text=a.scope AND c.name=a.name
WHERE c.status NOT IN ('ACTIVE','PAUSED') OR c.ends_at <= now();
CREATE TEMP TABLE cleanup_rounds ON COMMIT DROP AS
SELECT r.id FROM public.rounds r, cleanup_scope a
WHERE r.competition_id IN (SELECT id FROM cleanup_competitions)
  OR (a.scope='legacy' AND r.competition_id IS NULL AND r.id=ANY(a.legacy_rounds));
CREATE TEMP TABLE cleanup_participants ON COMMIT DROP AS
SELECT p.id FROM public.participants p, cleanup_scope a
WHERE p.competition_id IN (SELECT id FROM cleanup_competitions) OR (a.scope='legacy' AND p.competition_id IS NULL);
CREATE TEMP TABLE cleanup_entries ON COMMIT DROP AS
SELECT id FROM public.submissions
WHERE round_id IN (SELECT id FROM cleanup_rounds) AND participant_id IN (SELECT id FROM cleanup_participants);
CREATE TEMP TABLE cleanup_images ON COMMIT DROP AS
SELECT id,object_key FROM public.submission_images WHERE submission_id IN (SELECT id FROM cleanup_entries);
CREATE TEMP TABLE cleanup_sponsors ON COMMIT DROP AS
SELECT id,logo_object_key FROM public.competition_sponsors WHERE competition_id IN (SELECT id FROM cleanup_competitions);
CREATE TEMP TABLE cleanup_objects ON COMMIT DROP AS
SELECT object_key FROM cleanup_images
UNION SELECT logo_object_key FROM cleanup_sponsors WHERE logo_object_key IS NOT NULL;
CREATE TEMP TABLE cleanup_scores ON COMMIT DROP AS
SELECT id FROM public.judge_scores WHERE submission_id IN (SELECT id FROM cleanup_entries);

DO $$
DECLARE target cleanup_scope%ROWTYPE;
BEGIN
  SELECT * INTO STRICT target FROM cleanup_scope;
  IF (target.scope='legacy' AND (
      target.name <> 'Previous Sydney demo' OR cardinality(target.legacy_rounds)=0
      OR (SELECT count(*) FROM cleanup_rounds) <> cardinality(target.legacy_rounds)
      OR EXISTS(SELECT FROM rounds WHERE competition_id IS NULL AND id NOT IN (SELECT id FROM cleanup_rounds))
    )) OR (target.scope<>'legacy' AND (SELECT count(*) FROM cleanup_competitions)<>1)
    OR (SELECT count(*) FROM cleanup_participants)<>target.participants
    OR (SELECT count(*) FROM cleanup_entries)<>target.submissions
    OR (SELECT count(*) FROM cleanup_objects)<>target.objects
    OR EXISTS(SELECT FROM submissions WHERE status='RESERVED')
    OR EXISTS(SELECT FROM cleanup_objects WHERE object_key !~ '^private-photo-tests/[^|]+$' OR object_key LIKE 'private-photo-tests/official/%')
    OR EXISTS(SELECT FROM public.submission_images WHERE object_key IN (SELECT object_key FROM cleanup_objects)
      AND id NOT IN (SELECT id FROM cleanup_images))
    OR EXISTS(SELECT FROM public.competition_sponsors WHERE logo_object_key IN (SELECT object_key FROM cleanup_objects)
      AND id NOT IN (SELECT id FROM cleanup_sponsors))
    OR EXISTS(SELECT FROM public.photo_matches WHERE
      (first_image_id IN (SELECT id FROM cleanup_images)) <> (second_image_id IN (SELECT id FROM cleanup_images)))
  THEN RAISE EXCEPTION 'Demo scope, counts, reservations or shared references changed'; END IF;
  IF (SELECT count(*) FROM pg_trigger WHERE tgenabled='O' AND (tgrelid,tgname) IN (
    ('public.judge_scores'::regclass,'judge_scores_finalized_immutable'),
    ('public.published_score_amendments'::regclass,'approved_score_amendments_immutable'),
    ('public.weekly_publication_amendments'::regclass,'weekly_publication_amendments_immutable'),
    ('public.weekly_publications'::regclass,'weekly_publication_immutable')
  )) <> 4 THEN RAISE EXCEPTION 'Expected demo audit triggers differ'; END IF;
END $$;

-- Scope is checked before suppressing these four immutability triggers inside this transaction.
ALTER TABLE public.judge_scores DISABLE TRIGGER judge_scores_finalized_immutable;
ALTER TABLE public.published_score_amendments DISABLE TRIGGER approved_score_amendments_immutable;
ALTER TABLE public.weekly_publication_amendments DISABLE TRIGGER weekly_publication_amendments_immutable;
ALTER TABLE public.weekly_publications DISABLE TRIGGER weekly_publication_immutable;

DELETE FROM public.returning_code_requests WHERE participant_id IN (SELECT id FROM cleanup_participants);
DELETE FROM public.returning_code_replacements WHERE participant_id IN (SELECT id FROM cleanup_participants);
DELETE FROM public.competition_final_awards WHERE competition_id IN (SELECT id FROM cleanup_competitions);
DELETE FROM public.competition_final_publications WHERE competition_id IN (SELECT id FROM cleanup_competitions);
DELETE FROM public.competition_final_reviews WHERE competition_id IN (SELECT id FROM cleanup_competitions);
DELETE FROM public.competition_score_corrections WHERE submission_id IN (SELECT id FROM cleanup_entries);
DELETE FROM public.published_score_correction_requests WHERE round_id IN (SELECT id FROM cleanup_rounds);
DELETE FROM public.published_score_amendments WHERE round_id IN (SELECT id FROM cleanup_rounds);
DELETE FROM public.weekly_publication_amendments WHERE round_id IN (SELECT id FROM cleanup_rounds);
DELETE FROM public.weekly_publications WHERE round_id IN (SELECT id FROM cleanup_rounds);
DELETE FROM public.judge_score_revisions WHERE score_id IN (SELECT id FROM cleanup_scores);
DELETE FROM public.judge_scores WHERE id IN (SELECT id FROM cleanup_scores);
DELETE FROM public.final_judge_scores WHERE submission_id IN (SELECT id FROM cleanup_entries);
DELETE FROM public.weekly_score_revisions WHERE submission_id IN (SELECT id FROM cleanup_entries);
DELETE FROM public.scored_shortlist_versions WHERE round_id IN (SELECT id FROM cleanup_rounds);
DELETE FROM public.shortlist_publications WHERE round_id IN (SELECT id FROM cleanup_rounds);
DELETE FROM public.shortlist_reviews WHERE round_id IN (SELECT id FROM cleanup_rounds);
DELETE FROM public.judge_reassignments WHERE round_id IN (SELECT id FROM cleanup_rounds);
DELETE FROM public.judging_assignments WHERE round_id IN (SELECT id FROM cleanup_rounds);
DELETE FROM public.judging_weeks WHERE round_id IN (SELECT id FROM cleanup_rounds);
DELETE FROM public.competition_workflow_rounds WHERE round_id IN (SELECT id FROM cleanup_rounds);
DELETE FROM public.photo_matches WHERE first_image_id IN (SELECT id FROM cleanup_images) AND second_image_id IN (SELECT id FROM cleanup_images);
DELETE FROM public.submission_images WHERE id IN (SELECT id FROM cleanup_images);
DELETE FROM public.submissions WHERE id IN (SELECT id FROM cleanup_entries);
DELETE FROM public.rounds WHERE id IN (SELECT id FROM cleanup_rounds);
DELETE FROM public.participants WHERE id IN (SELECT id FROM cleanup_participants);
DELETE FROM public.competition_sponsors WHERE id IN (SELECT id FROM cleanup_sponsors);
DELETE FROM public.competition_prize_settings WHERE competition_id IN (SELECT id FROM cleanup_competitions);
DELETE FROM public.competition_round_settings WHERE competition_id IN (SELECT id FROM cleanup_competitions);
DELETE FROM public.competitions WHERE id IN (SELECT id FROM cleanup_competitions);
DELETE FROM public.final_result_versions WHERE EXISTS(SELECT FROM cleanup_scope WHERE scope='legacy');
DELETE FROM public.competition_workflow WHERE id AND EXISTS(SELECT FROM cleanup_scope WHERE scope='legacy');

ALTER TABLE public.weekly_publications ENABLE TRIGGER weekly_publication_immutable;
ALTER TABLE public.weekly_publication_amendments ENABLE TRIGGER weekly_publication_amendments_immutable;
ALTER TABLE public.published_score_amendments ENABLE TRIGGER approved_score_amendments_immutable;
ALTER TABLE public.judge_scores ENABLE TRIGGER judge_scores_finalized_immutable;

SELECT scope,(SELECT count(*) FROM cleanup_participants) AS participants_removed,
  (SELECT count(*) FROM cleanup_entries) AS submissions_removed,(SELECT count(*) FROM cleanup_objects) AS objects_to_reconcile
FROM cleanup_scope;
COMMIT;
