BEGIN;
CREATE TABLE public.competitions (
    id uuid PRIMARY KEY,
    name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120),
    status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'ACTIVE', 'COMPLETED', 'ARCHIVED')),
    starts_at timestamptz NOT NULL,
    ends_at timestamptz NOT NULL,
    final_opens_at timestamptz NOT NULL,
    final_closes_at timestamptz NOT NULL,
    results_at timestamptz NOT NULL,
    winner_count integer NOT NULL CHECK (winner_count BETWEEN 1 AND 20),
    gift_hamper text CHECK (length(gift_hamper) <= 1000),
    revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (starts_at < final_opens_at AND final_opens_at < final_closes_at
           AND final_closes_at <= results_at AND results_at < ends_at)
);

CREATE UNIQUE INDEX competitions_one_active_idx ON public.competitions (status) WHERE status = 'ACTIVE';

CREATE TABLE public.competition_round_settings (
    competition_id uuid NOT NULL REFERENCES public.competitions (id),
    number integer NOT NULL CHECK (number BETWEEN 1 AND 52),
    opens_at timestamptz NOT NULL,
    closes_at timestamptz NOT NULL,
    publish_after timestamptz NOT NULL,
    shortlist_limit integer NOT NULL CHECK (shortlist_limit BETWEEN 1 AND 10000),
    PRIMARY KEY (competition_id, number),
    CHECK (opens_at < closes_at AND closes_at <= publish_after)
);

CREATE TABLE public.competition_prize_settings (
    competition_id uuid NOT NULL REFERENCES public.competitions (id),
    position integer NOT NULL CHECK (position BETWEEN 1 AND 20),
    title text CHECK (length(title) <= 120),
    details text CHECK (length(details) <= 1000),
    visible boolean NOT NULL DEFAULT false,
    PRIMARY KEY (competition_id, position),
    CHECK (title IS NOT NULL OR details IS NOT NULL)
);
COMMIT;
