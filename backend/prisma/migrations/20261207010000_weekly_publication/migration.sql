BEGIN;

CREATE TABLE public.weekly_publications (
    round_id uuid PRIMARY KEY REFERENCES public.rounds(id) ON DELETE RESTRICT ON UPDATE CASCADE,
    state text NOT NULL CHECK (state IN ('DRAFT', 'APPROVED', 'PUBLISHED')),
    version integer NOT NULL CHECK (version > 0),
    winners jsonb NOT NULL CHECK (jsonb_typeof(winners) = 'array'),
    resolution text NOT NULL,
    approved_by text,
    published_at timestamptz(3),
    CHECK ((state = 'DRAFT') = (approved_by IS NULL)),
    CHECK ((state = 'PUBLISHED') = (published_at IS NOT NULL))
);

CREATE FUNCTION public.protect_weekly_publication() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
    IF OLD.state = 'PUBLISHED' THEN
        RAISE EXCEPTION 'Published results are immutable' USING ERRCODE = 'check_violation';
    END IF;
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER weekly_publication_immutable BEFORE UPDATE OR DELETE ON public.weekly_publications
    FOR EACH ROW EXECUTE FUNCTION public.protect_weekly_publication();

CREATE VIEW public.published_weekly_results AS
    SELECT r.number AS week, p.round_id, p.winners, p.published_at
    FROM public.weekly_publications p JOIN public.rounds r ON r.id = p.round_id
    WHERE p.state = 'PUBLISHED';

COMMIT;
