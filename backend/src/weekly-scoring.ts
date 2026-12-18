import { Prisma } from "./generated/prisma/client.js";
import { compareFinalized, criterionUnits, rankFinalized } from "./event-results.js";
import { revisedRubric, revisedScale, rubric, scale } from "./judging.js";
import { shortSubmissionId } from "./submission-reference.js";

export type Candidate = { participantId: string; submissionId: string; sum: number; criteria: number[] };
export type WeeklyScore = { version: number; marks: Prisma.JsonValue; total: Prisma.Decimal; finalized: boolean;
  comments: string; reason: string | null; recordedAt: Date };
type Db = Prisma.TransactionClient;

export function exactWeeklyScore(score: WeeklyScore, expectedScale: string = scale) {
  const stored = score.marks as { scale?: string; criteria?: Record<string, number> } | null;
  if (!score.finalized || stored?.scale !== expectedScale || !stored.criteria) return;
  const criteria = criterionUnits(score.marks);
  if (!criteria) return;
  const sum = (expectedScale === revisedScale ? revisedRubric : rubric).reduce((value, { key, weight }) => value + stored.criteria![key] * weight, 0);
  if (score.total.mul(100).toNumber() !== sum) return;
  return { sum, criteria };
}

export function recommendShortlist(candidates: Candidate[], limit: number) {
  const rows = rankFinalized(candidates.map(({ submissionId, ...candidate }) => ({ ...candidate, entryId: submissionId })), 1);
  const recommended = rows.slice(0, limit).map(({ participantId, entryIds, sum, criteria }) => ({
    participantId, submissionId: [...entryIds].sort()[0], sum, criteria,
  }));
  return { rows, recommended };
}

export async function weeklyReviewRows(db: Db, roundId: string, expectedScale: string = scale, pageIds?: string[]) {
  const rows = await db.$queryRaw<(Partial<WeeklyScore> & { participantId: string; legacyId: string; name: string; slot: number; week: number; judgeCount: number; revised: boolean })[]>`
    SELECT p.public_id AS "participantId",s.public_id AS "legacyId",p.name,s.slot,r.number AS week,roster.n AS "judgeCount",
      coalesce(w.version,0) AS version, CASE WHEN w.version IS NOT NULL THEN w.marks ELSE j.marks END AS marks,
      CASE WHEN w.version IS NOT NULL THEN w.total ELSE j.total END AS total,
      CASE WHEN w.version IS NOT NULL THEN w.comments ELSE j.comments END AS comments,
      CASE WHEN w.version IS NOT NULL THEN w.finalized ELSE j.finalized_at IS NOT NULL END AS finalized,
      coalesce(w.recorded_at,j.finalized_at) AS "recordedAt",w.reason,w.version IS NOT NULL AS revised
    FROM public.submissions s JOIN public.rounds r ON r.id=s.round_id JOIN public.participants p ON p.id=s.participant_id
    JOIN LATERAL (SELECT count(*)::int n,(array_agg(a.judge_id))[1] AS judge
      FROM public.judging_assignments a JOIN public.judges u ON u.id=a.judge_id AND u.active WHERE a.round_id=s.round_id) roster ON true
    LEFT JOIN LATERAL (SELECT * FROM public.weekly_score_revisions v WHERE v.submission_id=s.id AND v.judge_id=roster.judge ORDER BY version DESC LIMIT 1) w ON true
    LEFT JOIN public.judge_scores j ON j.submission_id=s.id AND j.judge_id=roster.judge
      AND NOT EXISTS (SELECT 1 FROM public.published_score_amendments a WHERE a.score_id=j.id AND a.approved_at IS NOT NULL)
    WHERE s.round_id=${roundId}::uuid AND s.status='SUBMITTED'
      ${pageIds === undefined ? Prisma.empty : Prisma.sql`AND s.id=ANY(${pageIds}::uuid[])`}`;
  return rows.map((row) => {
    const value = row.judgeCount === 1 && row.total ? exactWeeklyScore(row as WeeklyScore, expectedScale) : undefined;
    return { participantId: row.participantId, name: row.name, week: row.week,
      submissionId: shortSubmissionId(row.participantId,row.week,row.slot) ?? row.legacyId, value,
      status: value ? "Scored" : row.revised && !row.finalized ? "Draft Score" : "Pending Review" };
  }).sort((a,b) => a.value && b.value ? compareFinalized(a.value,b.value) || (a.submissionId ?? "").localeCompare(b.submissionId ?? "")
    : Number(Boolean(b.value)) - Number(Boolean(a.value)));
}

export async function currentWeeklyScore(db: Db, id: string, judge: string) {
  const [weekly] = await db.$queryRaw<WeeklyScore[]>`SELECT version,marks,total,finalized,comments,reason,recorded_at AS "recordedAt"
    FROM public.weekly_score_revisions WHERE submission_id=${id}::uuid AND judge_id=${judge}::uuid ORDER BY version DESC LIMIT 1`;
  if (weekly) return weekly;
  const [legacy] = await db.$queryRaw<WeeklyScore[]>`SELECT 0 AS version,j.marks,j.total,true AS finalized,j.comments,
    NULL::text AS reason,j.finalized_at AS "recordedAt" FROM public.judge_scores j
    WHERE j.submission_id=${id}::uuid AND j.judge_id=${judge}::uuid AND j.finalized_at IS NOT NULL
      AND NOT EXISTS(SELECT 1 FROM public.published_score_amendments a WHERE a.score_id=j.id AND a.approved_at IS NOT NULL)`;
  return legacy && exactWeeklyScore(legacy) ? legacy : undefined;
}

export async function shortlistState(db: Db, roundId: string, published = false) {
  return (await db.$queryRaw<{ version: number; approvedVersion: number | null; state: string; entries: Candidate[]; recordedAt: Date; automatic: boolean; skipped: string[] }[]>`
    SELECT version,approved_version AS "approvedVersion",state,entries,recorded_at AS "recordedAt",automatic,
      skipped_participants AS skipped FROM public.scored_shortlist_versions
    WHERE round_id=${roundId}::uuid AND (NOT ${published} OR state='PUBLISHED') ORDER BY version DESC LIMIT 1`)[0];
}
