BEGIN;

ALTER TABLE public.submissions ADD COLUMN photo_check_status text NOT NULL DEFAULT 'PENDING'
    CHECK (photo_check_status IN ('PENDING', 'COMPLETE', 'FAILED', 'PARTIAL'));
ALTER TABLE public.submission_images ADD COLUMN filename_hash text CHECK (filename_hash ~ '^[a-f0-9]{64}$');
CREATE INDEX submission_images_filename_hash_idx ON public.submission_images(filename_hash) WHERE filename_hash IS NOT NULL;

CREATE TABLE public.photo_matches (
    first_image_id uuid NOT NULL REFERENCES public.submission_images(id) ON DELETE CASCADE,
    second_image_id uuid NOT NULL REFERENCES public.submission_images(id) ON DELETE CASCADE,
    exact boolean NOT NULL,
    perceptual boolean NOT NULL,
    filename boolean NOT NULL,
    PRIMARY KEY (first_image_id, second_image_id),
    CHECK (first_image_id < second_image_id AND (exact OR perceptual OR filename))
);
CREATE INDEX photo_matches_second_idx ON public.photo_matches(second_image_id);

CREATE FUNCTION public.check_submission_photos(target_id uuid) RETURNS void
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
    JOIN public.submission_images other ON other.submission_id<>target.submission_id
    JOIN public.submissions entry ON entry.id=other.submission_id AND entry.status='SUBMITTED'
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
REVOKE ALL ON FUNCTION public.check_submission_photos(uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.protect_finalized_judge_score() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    IF OLD.finalized_at IS NOT NULL THEN
        IF TG_OP = 'UPDATE' AND NEW.version=OLD.version+1 AND NEW.finalized_at IS NOT NULL
           AND NEW.id=OLD.id AND NEW.submission_id=OLD.submission_id AND NEW.judge_id=OLD.judge_id
           AND EXISTS (SELECT FROM public.judge_score_revisions v WHERE v.score_id=OLD.id
               AND v.version=NEW.version AND v.reason IS NOT NULL AND v.finalized
               AND v.marks=NEW.marks AND v.total=NEW.total AND v.comments=NEW.comments)
           AND NOT EXISTS (
               SELECT FROM public.submissions s JOIN public.weekly_publications p ON p.round_id=s.round_id
               WHERE s.id=OLD.submission_id AND (p.state='APPROVED' OR
                   (p.state='PUBLISHED' AND NOT EXISTS (
                       SELECT FROM public.weekly_publication_amendments a
                       WHERE a.round_id=p.round_id AND a.state='DRAFT'))))
        THEN RETURN NEW; END IF;
        RAISE EXCEPTION 'Finalized score requires a recorded revision and unpublished results changes' USING ERRCODE='check_violation';
    END IF;
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
END;
$$;

COMMIT;
