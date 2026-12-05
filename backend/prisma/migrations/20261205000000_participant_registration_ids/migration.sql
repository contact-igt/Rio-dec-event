BEGIN;

ALTER TABLE public.participants ADD COLUMN legacy_public_id TEXT;
CREATE UNIQUE INDEX participants_legacy_public_id_key ON public.participants(legacy_public_id);

CREATE SEQUENCE public.participant_registration_id_seq AS bigint NO CYCLE
    OWNED BY public.participants.public_id;

WITH numbered AS (
    SELECT id, row_number() OVER (ORDER BY created_at, id) AS registration_number
    FROM public.participants
)
UPDATE public.participants AS participant
SET legacy_public_id = participant.public_id,
    public_id = 'RIO' || to_char(numbered.registration_number, 'FM9999999999999999000')
FROM numbered
WHERE participant.id = numbered.id;

SELECT setval('public.participant_registration_id_seq'::regclass, GREATEST(count(*), 1), count(*) > 0)
FROM public.participants;

ALTER TABLE public.participants
    ALTER COLUMN public_id SET DEFAULT ('RIO'::text || to_char(nextval('public.participant_registration_id_seq'::regclass), 'FM9999999999999999000'::text)),
    ADD CONSTRAINT participants_registration_id_format CHECK (public_id ~ '^RIO(00[1-9]|0[1-9][0-9]|[1-9][0-9]{2,18})$');

DO $$
DECLARE
    writer record;
BEGIN
    FOR writer IN
        SELECT oid, rolname FROM pg_roles
        WHERE rolname IN ('rio_runtime', 'rio_private_registration_test', 'rio_private_photo_test', 'rio_demo_photo_writer')
    LOOP
        IF has_column_privilege(writer.oid, 'public.participants', 'public_id', 'INSERT') THEN
            EXECUTE format('GRANT USAGE ON SEQUENCE public.participant_registration_id_seq TO %I', writer.rolname);
            IF writer.rolname IN ('rio_private_photo_test', 'rio_demo_photo_writer') THEN
                EXECUTE format('GRANT SELECT (legacy_public_id) ON public.participants TO %I', writer.rolname);
            END IF;
        END IF;
    END LOOP;
END $$;

COMMIT;
