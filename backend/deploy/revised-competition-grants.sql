BEGIN;
GRANT SELECT (revised_workflow, final_entry_policy) ON public.competitions TO rio_official_photo_writer;
GRANT SELECT (revised_workflow, final_entry_policy, final_shortlist_limit, final_shortlist_at, final_shortlist_select_at, final_review_opens_at)
      ON public.competitions TO rio_official_admin_reader;
GRANT SELECT (exclusive_final) ON public.rounds TO rio_official_photo_writer, rio_official_admin_reader, rio_official_judging_writer;
GRANT INSERT (exclusive_final) ON public.rounds TO rio_official_judging_writer;
GRANT SELECT (entry_key, submitted_at), INSERT (entry_key) ON public.submissions TO rio_official_photo_writer;
GRANT INSERT (revised_workflow, final_entry_policy, final_shortlist_limit, final_shortlist_at, final_shortlist_select_at, final_review_opens_at),
      UPDATE (revised_workflow, final_entry_policy, final_shortlist_limit, final_shortlist_at, final_shortlist_select_at, final_review_opens_at)
      ON public.competitions TO rio_official_judging_writer;
GRANT EXECUTE ON FUNCTION public.rio_final_eligible(uuid,text) TO rio_official_photo_writer, rio_official_judging_writer;
COMMIT;
