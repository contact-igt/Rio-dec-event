GRANT SELECT (status, closes_at) ON public.rounds TO rio_judging_writer;
GRANT SELECT, INSERT ON public.weekly_publications TO rio_judging_writer;
GRANT UPDATE (state, version, winners, resolution, approved_by, published_at)
    ON public.weekly_publications TO rio_judging_writer;
GRANT SELECT ON public.published_weekly_results TO rio_admin_live_reader, rio_demo_photo_writer;
