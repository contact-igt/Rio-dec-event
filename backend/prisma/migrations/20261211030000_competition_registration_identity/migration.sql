BEGIN;

CREATE UNIQUE INDEX participants_legacy_whatsapp_key ON public.participants (whatsapp)
  WHERE competition_id IS NULL;
CREATE UNIQUE INDEX participants_competition_whatsapp_key ON public.participants (competition_id, whatsapp)
  WHERE competition_id IS NOT NULL;
ALTER TABLE public.participants DROP CONSTRAINT participants_whatsapp_key;

CREATE OR REPLACE FUNCTION public.check_submission_photos(target_id uuid) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    -- Serialize completed checks so simultaneous uploads cannot both miss the other submission.
    PERFORM pg_advisory_xact_lock(hashtextextended('rio-photo-comparison', 0));
    IF NOT EXISTS (SELECT 1 FROM public.submissions WHERE id=target_id AND status='SUBMITTED') THEN
        RETURN;
    END IF;

    INSERT INTO public.photo_matches (first_image_id, second_image_id, exact, perceptual, filename)
    SELECT least(target.id, other.id), greatest(target.id, other.id), match.exact, match.perceptual, match.filename
    FROM public.submission_images target
    JOIN public.submissions origin ON origin.id=target.submission_id
    JOIN public.submission_images other ON other.submission_id<>target.submission_id
    JOIN public.submissions entry ON entry.id=other.submission_id AND entry.status='SUBMITTED'
      AND entry.competition_id IS NOT DISTINCT FROM origin.competition_id
    CROSS JOIN LATERAL (
        SELECT coalesce(target.sha256=other.sha256,false) AS exact,
            coalesce(target.perceptual_hash NOT IN ('0000000000000000','ffffffffffffffff')
                AND other.perceptual_hash NOT IN ('0000000000000000','ffffffffffffffff')
                AND bit_count(('x'||target.perceptual_hash)::bit(64) # ('x'||other.perceptual_hash)::bit(64))<=5,false) AS perceptual,
            coalesce(target.filename_hash=other.filename_hash,false) AS filename
    ) match
    WHERE target.submission_id=target_id AND (match.exact OR match.perceptual OR match.filename)
    ON CONFLICT (first_image_id, second_image_id) DO UPDATE
        SET exact=excluded.exact, perceptual=excluded.perceptual, filename=excluded.filename;

    UPDATE public.submissions SET photo_check_status=CASE WHEN (
        SELECT count(*) FROM public.submission_images WHERE submission_id=target_id
            AND sha256 IS NOT NULL AND perceptual_hash IS NOT NULL AND filename_hash IS NOT NULL
    )=2 THEN 'COMPLETE' ELSE 'PARTIAL' END WHERE id=target_id;
END;
$$;

COMMIT;
