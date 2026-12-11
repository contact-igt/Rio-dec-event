import type { Prisma } from "./generated/prisma/client.js";

export type CompetitionEntry = { competitionId: string; id: string; number: number; closesAtMs: number };

export async function lockCompetitionEntry(db: Prisma.TransactionClient) {
  await db.$queryRaw`SELECT pg_advisory_xact_lock_shared(hashtextextended('rio-client-workflow',0))::text`;
}

export async function hasManagedCompetition(db: Prisma.TransactionClient) {
  const [row] = await db.$queryRaw<{ present:boolean }[]>`
    SELECT EXISTS(SELECT FROM public.competitions WHERE status<>'DRAFT') AS present`;
  return row.present;
}

export async function openCompetitionEntry(db: Prisma.TransactionClient, at: number) {
  const time = new Date(at);
  const rows = await db.$queryRaw<{ competitionId: string; id: string; number: number; endsAt: Date }[]>`
    SELECT c.id AS "competitionId",r.id,r.number,least(c.ends_at,r.closes_at,s.closes_at) AS "endsAt"
    FROM public.competitions c
    JOIN public.rounds r ON r.competition_id=c.id
    JOIN public.competition_round_settings s ON (s.competition_id,s.number)=(r.competition_id,r.number)
    WHERE c.status='ACTIVE' AND c.starts_at<=${time} AND ${time}<c.ends_at
      AND r.status IN ('PLANNED','OPEN') AND r.opens_at<=${time} AND ${time}<r.closes_at
      AND s.opens_at<=${time} AND ${time}<s.closes_at
    LIMIT 2`;
  if (rows.length !== 1) return undefined;
  const { competitionId, id, number, endsAt } = rows[0];
  return { competitionId, id, number, closesAtMs: endsAt.getTime() };
}

export function sameCompetitionRound(
  first: Pick<CompetitionEntry, "id" | "competitionId"> | undefined,
  second: Pick<CompetitionEntry, "id" | "competitionId">,
) {
  return first?.id === second.id && first.competitionId === second.competitionId;
}
