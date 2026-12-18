GRANT INSERT (participant_id, code_hash) ON public.returning_code_replacements TO rio_official_photo_writer;
GRANT SELECT (code_hash) ON public.returning_code_replacements TO rio_official_judging_writer;
