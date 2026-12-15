\set ON_ERROR_STOP on
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '45s';
SELECT set_config('rio.cleanup_manifest', :'manifest', true),
       set_config('rio.cleanup_recovery', :'recovery_point', true),
       set_config('rio.cleanup_approval', :'approved', true) \gset
DO $$
DECLARE
  manifest jsonb := current_setting('rio.cleanup_manifest')::jsonb;
  recovery timestamptz := current_setting('rio.cleanup_recovery')::timestamptz;
  official_id constant uuid := '67815934-cf56-4bfe-8422-c97fd6200bdf';
  competition_ids constant uuid[] := ARRAY['44bfd32b-052d-47b5-8458-d80416034d52','6b041dce-3527-4d7a-8520-1b52aa386e70','edf25697-152a-469c-ad23-ea6f8d7f8804']::uuid[];
  target jsonb;
  target_id uuid;
  participant_ids uuid[];
  round_ids uuid[];
  submission_ids uuid[];
  image_ids uuid[];
  sponsor_ids uuid[];
  score_ids uuid[];
  asset_keys text[];
  protected_before text;
  protected_after text;
  latest timestamptz;
BEGIN
  IF current_database() <> 'rio_kolam' OR current_user <> 'rio_migrator'
    OR current_setting('rio.cleanup_approval') <> 'DELETE VERIFIED OFFICIAL TEST SCOPES'
    OR recovery <= clock_timestamp() - interval '20 minutes' OR recovery > clock_timestamp()
  THEN RAISE EXCEPTION 'Production cleanup requires the designated owner and fresh recovery evidence'; END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('rio-client-workflow',0));
  LOCK TABLE public.competitions, public.participants, public.rounds, public.submissions, public.submission_images,
    public.judges, public.judging_assignments, public.weekly_score_revisions, public.scored_shortlist_versions,
    public.competition_final_publications, public.returning_code_requests, public.instagram_verification_history
    IN SHARE ROW EXCLUSIVE MODE;
  SELECT greatest((SELECT max(updated_at) FROM judges),(SELECT max(updated_at) FROM competitions),
    (SELECT max(submitted_at) FROM submissions),(SELECT max(recorded_at) FROM weekly_score_revisions),
    (SELECT max(recorded_at) FROM scored_shortlist_versions),(SELECT max(published_at) FROM competition_final_publications),
    (SELECT max(greatest(requested_at,resolved_at)) FROM returning_code_requests),
    (SELECT max(reviewed_at) FROM instagram_verification_history)) INTO latest;
  IF latest IS NULL OR latest > recovery
    OR EXISTS (SELECT FROM competitions WHERE status IN ('ACTIVE','PAUSED'))
    OR EXISTS (SELECT FROM submissions WHERE status='RESERVED')
    OR NOT EXISTS (SELECT FROM competitions WHERE id=official_id AND status='DRAFT' AND deleted_at IS NULL)
    OR EXISTS (SELECT FROM participants WHERE competition_id=official_id)
    OR EXISTS (SELECT FROM submissions WHERE competition_id=official_id)
    OR ARRAY(SELECT (v->>'competitionId')::uuid FROM jsonb_array_elements(manifest) v ORDER BY 1) IS DISTINCT FROM competition_ids
  THEN RAISE EXCEPTION 'Live state, recovery coverage, or exact scope failed verification'; END IF;

  FOR target IN SELECT * FROM jsonb_array_elements(manifest) LOOP
    target_id := (target->>'competitionId')::uuid;
    IF NOT EXISTS (SELECT FROM competitions WHERE id=target_id AND status='COMPLETED' AND name=target->>'name' AND deleted_at IS NULL)
      OR ARRAY(SELECT id FROM participants WHERE competition_id=target_id ORDER BY id) IS DISTINCT FROM
         ARRAY(SELECT v::uuid FROM jsonb_array_elements_text(target->'participantIds') v ORDER BY 1)
      OR ARRAY(SELECT id FROM rounds WHERE competition_id=target_id ORDER BY id) IS DISTINCT FROM
         ARRAY(SELECT v::uuid FROM jsonb_array_elements_text(target->'roundIds') v ORDER BY 1)
      OR ARRAY(SELECT id FROM submissions WHERE competition_id=target_id ORDER BY id) IS DISTINCT FROM
         ARRAY(SELECT v::uuid FROM jsonb_array_elements_text(target->'submissionIds') v ORDER BY 1)
      OR (SELECT coalesce(jsonb_agg(jsonb_build_array(i.id,i.submission_id,i.object_key) ORDER BY i.id),'[]')
          FROM submission_images i JOIN submissions s ON s.id=i.submission_id WHERE s.competition_id=target_id) IS DISTINCT FROM
         (SELECT coalesce(jsonb_agg(jsonb_build_array(v->>'id',v->>'submissionId',v->>'key') ORDER BY (v->>'id')::uuid),'[]')
          FROM jsonb_array_elements(target->'images') v)
      OR (SELECT coalesce(jsonb_agg(jsonb_build_array(id,logo_object_key) ORDER BY id),'[]')
          FROM competition_sponsors WHERE competition_id=target_id AND logo_object_key IS NOT NULL) IS DISTINCT FROM
         (SELECT coalesce(jsonb_agg(jsonb_build_array(v->>'id',v->>'key') ORDER BY (v->>'id')::uuid),'[]')
          FROM jsonb_array_elements(target->'logos') v)
    THEN RAISE EXCEPTION 'Exact row or storage inventory changed for scope %', target_id; END IF;
  END LOOP;

  participant_ids := ARRAY(SELECT id FROM participants WHERE competition_id=ANY(competition_ids));
  round_ids := ARRAY(SELECT id FROM rounds WHERE competition_id=ANY(competition_ids));
  submission_ids := ARRAY(SELECT id FROM submissions WHERE competition_id=ANY(competition_ids));
  image_ids := ARRAY(SELECT id FROM submission_images WHERE submission_id=ANY(submission_ids));
  sponsor_ids := ARRAY(SELECT id FROM competition_sponsors WHERE competition_id=ANY(competition_ids));
  score_ids := ARRAY(SELECT id FROM judge_scores WHERE submission_id=ANY(submission_ids));
  asset_keys := ARRAY(SELECT object_key FROM submission_images WHERE id=ANY(image_ids)
    UNION ALL SELECT logo_object_key FROM competition_sponsors WHERE id=ANY(sponsor_ids) AND logo_object_key IS NOT NULL);
  IF cardinality(asset_keys) <> (SELECT count(DISTINCT k) FROM unnest(asset_keys) k)
    OR EXISTS(SELECT FROM submission_images WHERE object_key=ANY(asset_keys) AND NOT id=ANY(image_ids))
    OR EXISTS(SELECT FROM competition_sponsors WHERE logo_object_key=ANY(asset_keys) AND NOT id=ANY(sponsor_ids))
    OR EXISTS(SELECT FROM photo_matches WHERE (first_image_id=ANY(image_ids)) <> (second_image_id=ANY(image_ids)))
    OR (SELECT count(*) FROM pg_trigger WHERE tgenabled='O' AND (tgrelid,tgname) IN (
      ('public.judge_scores'::regclass,'judge_scores_finalized_immutable'),
      ('public.published_score_amendments'::regclass,'approved_score_amendments_immutable'),
      ('public.weekly_publication_amendments'::regclass,'weekly_publication_amendments_immutable'),
      ('public.weekly_publications'::regclass,'weekly_publication_immutable'))) <> 4
  THEN RAISE EXCEPTION 'Shared storage references or audit triggers prevent cleanup'; END IF;

  SELECT md5(jsonb_build_array(
    (SELECT jsonb_agg(to_jsonb(c) ORDER BY id) FROM competitions c WHERE NOT id=ANY(competition_ids)),
    (SELECT jsonb_agg(to_jsonb(j) ORDER BY id) FROM judges j),
    (SELECT jsonb_agg(to_jsonb(r) ORDER BY id) FROM rounds r WHERE NOT id=ANY(round_ids)),
    (SELECT jsonb_agg(to_jsonb(p) ORDER BY id) FROM participants p WHERE NOT id=ANY(participant_ids)),
    (SELECT jsonb_agg(to_jsonb(s) ORDER BY id) FROM submissions s WHERE NOT id=ANY(submission_ids)),
    (SELECT jsonb_agg(to_jsonb(i) ORDER BY id) FROM submission_images i WHERE NOT id=ANY(image_ids)),
    (SELECT jsonb_agg(to_jsonb(r) ORDER BY competition_id,number) FROM competition_round_settings r WHERE NOT competition_id=ANY(competition_ids)),
    (SELECT jsonb_agg(to_jsonb(p) ORDER BY competition_id,position) FROM competition_prize_settings p WHERE NOT competition_id=ANY(competition_ids))
  )::text) INTO protected_before;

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
  DELETE FROM public.instagram_verification_history WHERE competition_id=ANY(competition_ids);
  DELETE FROM public.participants WHERE id=ANY(participant_ids);
  DELETE FROM public.competition_sponsors WHERE id=ANY(sponsor_ids);
  DELETE FROM public.competition_prize_settings WHERE competition_id=ANY(competition_ids);
  DELETE FROM public.competition_round_settings WHERE competition_id=ANY(competition_ids);
  DELETE FROM public.competitions WHERE id=ANY(competition_ids);

  ALTER TABLE public.weekly_publications ENABLE TRIGGER weekly_publication_immutable;
  ALTER TABLE public.weekly_publication_amendments ENABLE TRIGGER weekly_publication_amendments_immutable;
  ALTER TABLE public.published_score_amendments ENABLE TRIGGER approved_score_amendments_immutable;
  ALTER TABLE public.judge_scores ENABLE TRIGGER judge_scores_finalized_immutable;
  SELECT md5(jsonb_build_array(
    (SELECT jsonb_agg(to_jsonb(c) ORDER BY id) FROM competitions c WHERE NOT id=ANY(competition_ids)),
    (SELECT jsonb_agg(to_jsonb(j) ORDER BY id) FROM judges j),
    (SELECT jsonb_agg(to_jsonb(r) ORDER BY id) FROM rounds r WHERE NOT id=ANY(round_ids)),
    (SELECT jsonb_agg(to_jsonb(p) ORDER BY id) FROM participants p WHERE NOT id=ANY(participant_ids)),
    (SELECT jsonb_agg(to_jsonb(s) ORDER BY id) FROM submissions s WHERE NOT id=ANY(submission_ids)),
    (SELECT jsonb_agg(to_jsonb(i) ORDER BY id) FROM submission_images i WHERE NOT id=ANY(image_ids)),
    (SELECT jsonb_agg(to_jsonb(r) ORDER BY competition_id,number) FROM competition_round_settings r WHERE NOT competition_id=ANY(competition_ids)),
    (SELECT jsonb_agg(to_jsonb(p) ORDER BY competition_id,position) FROM competition_prize_settings p WHERE NOT competition_id=ANY(competition_ids))
  )::text) INTO protected_after;

  IF protected_before IS DISTINCT FROM protected_after OR EXISTS(SELECT FROM competitions WHERE id=ANY(competition_ids))
    OR EXISTS(SELECT FROM submission_images WHERE object_key=ANY(asset_keys))
    OR EXISTS(SELECT FROM competition_sponsors WHERE logo_object_key=ANY(asset_keys))
  THEN RAISE EXCEPTION 'Protected-data or source reference postcheck failed'; END IF;
  RAISE NOTICE 'Removed exactly % competitions, % rounds, % participants and % submissions referencing % source objects',
    cardinality(competition_ids),cardinality(round_ids),cardinality(participant_ids),cardinality(submission_ids),cardinality(asset_keys);
END $$;
COMMIT;
