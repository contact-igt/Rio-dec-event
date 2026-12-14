BEGIN;
ALTER TABLE public.competitions
  ADD COLUMN revised_workflow boolean NOT NULL DEFAULT false,
  ADD COLUMN final_entry_policy text NOT NULL DEFAULT 'DAILY' CHECK (final_entry_policy IN ('DAILY', 'ONCE', 'PENDING')),
  ADD COLUMN final_shortlist_limit integer CHECK (final_shortlist_limit BETWEEN 1 AND 10000),
  ADD COLUMN final_shortlist_at timestamptz,
  ADD COLUMN final_shortlist_select_at timestamptz,
  ADD COLUMN final_review_opens_at timestamptz,
  DROP CONSTRAINT competitions_check,
  ADD CONSTRAINT competitions_schedule_check CHECK (
    starts_at < final_opens_at AND final_opens_at < final_closes_at AND final_closes_at <= results_at
    AND (CASE WHEN revised_workflow THEN final_closes_at <= ends_at ELSE results_at < ends_at END)),
  ADD CONSTRAINT revised_final_policy_confirmed CHECK (NOT revised_workflow OR status = 'DRAFT' OR final_entry_policy <> 'PENDING'),
  ADD CONSTRAINT revised_competition_schedule_check CHECK (
    NOT revised_workflow OR (final_shortlist_limit IS NOT NULL AND final_shortlist_limit >= winner_count
      AND final_review_opens_at >= final_opens_at AND final_review_opens_at <= final_shortlist_at
      AND final_review_opens_at IS NOT NULL AND final_shortlist_at IS NOT NULL
      AND final_shortlist_select_at IS NOT NULL AND final_shortlist_select_at >= final_closes_at
      AND final_shortlist_at >= final_shortlist_select_at AND results_at >= final_shortlist_at));
ALTER TABLE public.competition_round_settings
  ADD COLUMN exclusive_final boolean NOT NULL DEFAULT false,
  DROP CONSTRAINT competition_round_settings_number_check,
  ADD CONSTRAINT competition_round_settings_number_check CHECK (number BETWEEN 1 AND CASE WHEN exclusive_final THEN 53 ELSE 52 END);
ALTER TABLE public.rounds ADD COLUMN exclusive_final boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX rounds_one_exclusive_final ON public.rounds (competition_id) WHERE exclusive_final;

ALTER TABLE public.submissions ADD COLUMN entry_key text;
ALTER TABLE public.submissions DROP CONSTRAINT submissions_slot_check;
ALTER TABLE public.submissions ADD CONSTRAINT submissions_slot_check CHECK (
  (entry_key IS NULL AND slot IN (1, 2)) OR (entry_key IS NOT NULL AND competition_id IS NOT NULL AND slot > 0
    AND (entry_key = 'FINAL' OR entry_key ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')));
CREATE UNIQUE INDEX submissions_daily_identity ON public.submissions (competition_id, participant_id, entry_key)
  WHERE entry_key IS NOT NULL;

CREATE FUNCTION public.rio_final_eligible(event_id uuid, registration_id text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.participants p
    JOIN public.rounds r ON r.competition_id=p.competition_id AND NOT r.exclusive_final
    JOIN LATERAL (
      SELECT entries FROM public.scored_shortlist_versions s
      WHERE s.round_id=r.id AND s.state='PUBLISHED' ORDER BY s.version DESC LIMIT 1
    ) published ON true
    WHERE p.competition_id=event_id AND p.public_id=registration_id
      AND published.entries @> jsonb_build_array(jsonb_build_object('participantId',p.public_id))
  )
$$;
REVOKE ALL ON FUNCTION public.rio_final_eligible(uuid,text) FROM PUBLIC;
COMMIT;
