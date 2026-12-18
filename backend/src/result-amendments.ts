import { Prisma } from "./generated/prisma/client.js";

export type ResultStore = Prisma.TransactionClient;
type Amendment = {
  version: number; state: string; winners: Prisma.JsonValue; resolution: string; approvedBy: string | null;
};

export async function latestAmendment(db: ResultStore, roundId: string) {
  const [result] = await db.$queryRaw<Amendment[]>`SELECT version,state,winners,resolution,approved_by AS "approvedBy"
    FROM public.weekly_publication_amendments WHERE round_id=${roundId}::uuid AND state<>'SUPERSEDED'
    ORDER BY version DESC LIMIT 1`;
  return result;
}

export async function writeAmendment(db: ResultStore, roundId: string, result: Amendment, publishedAt?: Date) {
  await db.$executeRaw`UPDATE public.weekly_publication_amendments SET state='SUPERSEDED' WHERE round_id=${roundId}::uuid
    AND state IN ('DRAFT','APPROVED')`;
  await db.$executeRaw`INSERT INTO public.weekly_publication_amendments (round_id,version,state,winners,resolution,approved_by,published_at)
    VALUES (${roundId}::uuid,${result.version},${result.state},${JSON.stringify(result.winners)}::jsonb,
      ${result.resolution},${result.approvedBy},${publishedAt ?? null})`;
}

export async function approvedScores(db: ResultStore, roundId: string) {
  const overrides = await db.$queryRaw<{ id: string; marks: Prisma.JsonValue; total: Prisma.Decimal }[]>`
    SELECT DISTINCT ON (score_id) score_id AS id,marks,total FROM public.published_score_amendments
    WHERE round_id=${roundId}::uuid AND approved_at IS NOT NULL ORDER BY score_id,approved_at DESC,id DESC`;
  return new Map(overrides.map(({ id, ...score }) => [id, score]));
}
