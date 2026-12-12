\set ON_ERROR_STOP on
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '45s';

SELECT set_config('rio.cleanup_request',jsonb_build_object(
  'scope',:'scope','name',:'expected_name','approved',:'approved',
  'recovery',:'recovery_point','participants',:'expected_participants','submissions',:'expected_submissions',
  'objects',:'expected_objects','rounds',:'legacy_round_ids'
)::text,true) AS cleanup_settings \gset

DO $$
DECLARE
  request jsonb := current_setting('rio.cleanup_request')::jsonb;
  scope text := request->>'scope';
  target_name text := request->>'name';
  recovery_point timestamptz := (request->>'recovery')::timestamptz;
  participants int := (request->>'participants')::int;
  submissions int := (request->>'submissions')::int;
  objects int := (request->>'objects')::int;
  legacy_rounds uuid[] := (request->>'rounds')::uuid[];
  competition_ids uuid[];
  round_ids uuid[];
  participant_ids uuid[];
  submission_ids uuid[];
  image_ids uuid[];
  sponsor_ids uuid[];
  object_keys text[];
  score_ids uuid[];
BEGIN
  IF current_database() <> 'rio_kolam_client_demo' OR request->>'approved' <> 'DELETE VERIFIED DEMO DATA'
    OR recovery_point <= clock_timestamp() - interval '20 minutes' OR recovery_point > clock_timestamp()
  THEN RAISE EXCEPTION 'Explicit demo approval and a fresh recovery point are required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('rio-client-workflow',0));

  competition_ids := ARRAY(SELECT c.id FROM public.competitions c WHERE c.id::text=scope AND c.name=target_name
    AND (c.status NOT IN ('ACTIVE','PAUSED') OR c.ends_at <= now()));
  round_ids := ARRAY(SELECT r.id FROM public.rounds r WHERE r.competition_id=ANY(competition_ids)
    OR (scope='legacy' AND r.competition_id IS NULL AND r.id=ANY(legacy_rounds)));
  participant_ids := ARRAY(SELECT p.id FROM public.participants p WHERE p.competition_id=ANY(competition_ids)
    OR (scope='legacy' AND p.competition_id IS NULL));
  submission_ids := ARRAY(SELECT s.id FROM public.submissions s
    WHERE s.round_id=ANY(round_ids) AND s.participant_id=ANY(participant_ids));
  image_ids := ARRAY(SELECT i.id FROM public.submission_images i WHERE i.submission_id=ANY(submission_ids));
  sponsor_ids := ARRAY(SELECT s.id FROM public.competition_sponsors s WHERE s.competition_id=ANY(competition_ids));
  object_keys := ARRAY(SELECT object_key FROM public.submission_images WHERE id=ANY(image_ids)
    UNION SELECT logo_object_key FROM public.competition_sponsors WHERE id=ANY(sponsor_ids) AND logo_object_key IS NOT NULL);
  score_ids := ARRAY(SELECT id FROM public.judge_scores WHERE submission_id=ANY(submission_ids));
  IF (scope='legacy' AND (
      target_name <> 'Previous Sydney demo' OR cardinality(legacy_rounds)=0
      OR cardinality(round_ids) <> cardinality(legacy_rounds)
      OR EXISTS(SELECT FROM rounds WHERE competition_id IS NULL AND NOT (id=ANY(round_ids)))
    )) OR (scope<>'legacy' AND cardinality(competition_ids)<>1)
    OR cardinality(participant_ids)<>participants
    OR cardinality(submission_ids)<>submissions
    OR cardinality(object_keys)<>objects
    OR EXISTS(SELECT FROM submissions WHERE status='RESERVED')
    OR EXISTS(SELECT FROM unnest(object_keys) object_key WHERE object_key !~ '^private-photo-tests/[^|]+$' OR object_key LIKE 'private-photo-tests/official/%')
    OR EXISTS(SELECT FROM public.submission_images WHERE object_key=ANY(object_keys)
      AND NOT (id=ANY(image_ids)))
    OR EXISTS(SELECT FROM public.competition_sponsors WHERE logo_object_key=ANY(object_keys)
      AND NOT (id=ANY(sponsor_ids)))
    OR EXISTS(SELECT FROM public.photo_matches WHERE
      (first_image_id=ANY(image_ids)) <> (second_image_id=ANY(image_ids)))
  THEN RAISE EXCEPTION 'Demo scope, counts, reservations or shared references changed'; END IF;
  IF (SELECT count(*) FROM pg_trigger WHERE tgenabled='O' AND (tgrelid,tgname) IN (
    ('public.judge_scores'::regclass,'judge_scores_finalized_immutable'),
    ('public.published_score_amendments'::regclass,'approved_score_amendments_immutable'),
    ('public.weekly_publication_amendments'::regclass,'weekly_publication_amendments_immutable'),
    ('public.weekly_publications'::regclass,'weekly_publication_immutable')
  )) <> 4 THEN RAISE EXCEPTION 'Expected demo audit triggers differ'; END IF;
  -- Scope is checked before suppressing these four immutability triggers inside this transaction.
  ALTER TABLE public.judge_scores DISABLE TRIGGER judge_scores_finalized_immutable;
  ALTER TABLE public.published_score_amendments DISABLE TRIGGER approved_score_amendments_immutable;
  ALTER TABLE public.weekly_publication_amendments DISABLE TRIGGER weekly_publication_amendments_immutable;
  ALTER TABLE public.weekly_publications DISABLE TRIGGER weekly_publication_immutable;

  DELETE FROM public.returning_code_requests WHERE participant_id=ANY(participant_ids);
  DELETE FROM public.returning_code_replacements WHERE participant_id=ANY(participant_ids);
  DELETE FROM public.competition_final_awards WHERE competition_id=ANY(competition_ids);
  DELETE FROM public.competition_final_publications WHERE competition_id=ANY(competition_ids);
  DELETE FROM public.competition_final_reviews WHERE competition_id=ANY(competition_ids);
  DELETE FROM public.competition_score_corrections WHERE submission_id=ANY(submission_ids);
  DELETE FROM public.published_score_correction_requests WHERE round_id=ANY(round_ids);
  DELETE FROM public.published_score_amendments WHERE round_id=ANY(round_ids);
  DELETE FROM public.weekly_publication_amendments WHERE round_id=ANY(round_ids);
  DELETE FROM public.weekly_publications WHERE round_id=ANY(round_ids);
  DELETE FROM public.judge_score_revisions WHERE score_id=ANY(score_ids);
  DELETE FROM public.judge_scores WHERE id=ANY(score_ids);
  DELETE FROM public.final_judge_scores WHERE submission_id=ANY(submission_ids);
  DELETE FROM public.weekly_score_revisions WHERE submission_id=ANY(submission_ids);
  DELETE FROM public.scored_shortlist_versions WHERE round_id=ANY(round_ids);
  DELETE FROM public.shortlist_publications WHERE round_id=ANY(round_ids);
  DELETE FROM public.shortlist_reviews WHERE round_id=ANY(round_ids);
  DELETE FROM public.judge_reassignments WHERE round_id=ANY(round_ids);
  DELETE FROM public.judging_assignments WHERE round_id=ANY(round_ids);
  DELETE FROM public.judging_weeks WHERE round_id=ANY(round_ids);
  DELETE FROM public.competition_workflow_rounds WHERE round_id=ANY(round_ids);
  DELETE FROM public.photo_matches WHERE first_image_id=ANY(image_ids) AND second_image_id=ANY(image_ids);
  DELETE FROM public.submission_images WHERE id=ANY(image_ids);
  DELETE FROM public.submissions WHERE id=ANY(submission_ids);
  DELETE FROM public.rounds WHERE id=ANY(round_ids);
  DELETE FROM public.participants WHERE id=ANY(participant_ids);
  DELETE FROM public.competition_sponsors WHERE id=ANY(sponsor_ids);
  DELETE FROM public.competition_prize_settings WHERE competition_id=ANY(competition_ids);
  DELETE FROM public.competition_round_settings WHERE competition_id=ANY(competition_ids);
  DELETE FROM public.competitions WHERE id=ANY(competition_ids);
  DELETE FROM public.final_result_versions WHERE scope='legacy';
  DELETE FROM public.competition_workflow WHERE id AND scope='legacy';

  ALTER TABLE public.weekly_publications ENABLE TRIGGER weekly_publication_immutable;
  ALTER TABLE public.weekly_publication_amendments ENABLE TRIGGER weekly_publication_amendments_immutable;
  ALTER TABLE public.published_score_amendments ENABLE TRIGGER approved_score_amendments_immutable;
  ALTER TABLE public.judge_scores ENABLE TRIGGER judge_scores_finalized_immutable;

  RAISE NOTICE 'Demo scope % removed (% participants, % submissions, % source objects)',scope,
    cardinality(participant_ids),cardinality(submission_ids),cardinality(object_keys);
END $$;

COMMIT;
