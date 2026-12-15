import { Router, json } from "express";
import type { StaffIdentity } from "./admin-auth.js";
import { checkedSelection, criterionUnits, prizeSlots, rankFinalized } from "./event-results.js";
import { Prisma, type PrismaClient } from "./generated/prisma/client.js";
import { revisedRubric, revisedScale, rubric, scale, scoreInput } from "./judging.js";
import { shortSubmissionId, submissionLookup } from "./submission-reference.js";
import { certificateOnHold, winnerCertificate } from "./winner-certificate.js";
import { currentWeeklyScore, recommendShortlist, shortlistState, weeklyReviewRows, type Candidate } from "./weekly-scoring.js";
import { hasManagedCompetition, openCompetitionEntry } from "./competition-entry.js";
import { demoAccessDeadline } from "./demo-schedule.js";
import { normalizeInstagramProfile } from "./instagram-profile.js";

type Db = Prisma.TransactionClient;
type Entry = { id: string; roundId: string; participantId: string; registrationId: string; week: number; slot: number };
type PublishedEntry = { participantId: string; submissionId: string };
type Result = { version: number; state: string; winners: PublishedEntry[]; resolution: string };
type Schedule = { startsAt: Date; endsAt: Date; finalOpensAt: Date; finalClosesAt: Date; resultsAt: Date; prizes: unknown; sponsors: unknown;
  revised?: boolean; finalReviewOpensAt?: Date; finalShortlistAt?: Date; finalShortlistSelectAt?: Date; finalShortlistLimit?: number; finalEntryPolicy?: "DAILY" | "ONCE";
  accessUntil: Date | null; winnerCount: number | null; name?: string; status?: string; instagramRequired?: boolean };
type Week = { id: string; week: number; final: boolean; opensAt: Date; closesAt: Date; roundStatus: string; publishAfter: Date; limit: number; total: number; pending: number;
  shortlisted: number; publishedAt: Date | null; entries: PublishedEntry[] | null };
type Score = { version: number; marks: Prisma.JsonValue; total: Prisma.Decimal; finalized: boolean; comments: string; reason: string | null; recordedAt: Date };

async function schedule(db: Db, scored = false, competitionId?: string | null) {
  const [event] = competitionId ? await db.$queryRaw<Schedule[]>`SELECT name,status,starts_at AS "startsAt",ends_at AS "endsAt",
    final_opens_at AS "finalOpensAt",final_closes_at AS "finalClosesAt",results_at AS "resultsAt",revised_workflow AS revised,
    final_review_opens_at AS "finalReviewOpensAt",final_shortlist_at AS "finalShortlistAt", final_shortlist_select_at AS "finalShortlistSelectAt",
    final_shortlist_limit AS "finalShortlistLimit",final_entry_policy AS "finalEntryPolicy",
    (revised_workflow AND instagram_verification_required) AS "instagramRequired",
    '[]' ::jsonb AS prizes,'[]'::jsonb AS sponsors,NULL::timestamptz AS "accessUntil",winner_count AS "winnerCount"
    FROM public.competitions WHERE id=${competitionId}::uuid AND deleted_at IS NULL` : await db.$queryRaw<Schedule[]>`SELECT starts_at AS "startsAt",ends_at AS "endsAt",final_opens_at AS "finalOpensAt",
    final_closes_at AS "finalClosesAt",results_at AS "resultsAt",prizes,sponsors,
    demo_access_until AS "accessUntil",winner_count AS "winnerCount" FROM public.competition_workflow WHERE id`;
  const weeks = await db.$queryRaw<Week[]>`SELECT r.id,r.number AS week,r.exclusive_final AS final,r.opens_at AS "opensAt",r.closes_at AS "closesAt",r.status AS "roundStatus",
    c.publish_after AS "publishAfter",c.shortlist_limit AS "limit",p.published_at AS "publishedAt",p.entries,
    count(s.id)::int AS total,count(s.id) FILTER (WHERE v.submission_id IS NULL)::int AS pending,
    count(s.id) FILTER (WHERE v.shortlisted)::int AS shortlisted
    FROM public.competition_workflow_rounds c JOIN public.rounds r ON r.id=c.round_id
    LEFT JOIN public.shortlist_publications p ON p.round_id=r.id
    LEFT JOIN public.submissions s ON s.round_id=r.id AND s.status='SUBMITTED'
    LEFT JOIN public.shortlist_reviews v ON v.submission_id=s.id
    ${competitionId !== undefined ? Prisma.sql`WHERE r.competition_id IS NOT DISTINCT FROM ${competitionId}::uuid` : Prisma.empty}
    GROUP BY r.id,c.round_id,p.round_id ORDER BY r.number`;
  if (scored) await Promise.all(weeks.map(async (week) => {
    const publication = await shortlistState(db, week.id, true);
    week.publishedAt = publication?.recordedAt ?? null;
    week.entries = publication?.entries.map(({ participantId, submissionId }) => ({ participantId, submissionId })) ?? null;
  }));
  return { event, weeks: weeks.filter((round) => !round.final), finalRound: weeks.find((round) => round.final) };
}

async function publishedFinal(db: Db, competitionId?: string) {
  if (competitionId) return finalReview(db,competitionId,true);
  return (await db.$queryRaw<Result[]>`SELECT version,state,winners,resolution FROM public.final_result_versions
    WHERE state='PUBLISHED' ORDER BY version DESC LIMIT 1`)[0];
}

async function finalReview(db: Db, competitionId?: string, published = false) {
  if (competitionId) return (await db.$queryRaw<Result[]>`SELECT version,state,winners,resolution FROM public.competition_final_reviews
    WHERE competition_id=${competitionId}::uuid AND (NOT ${published} OR state='PUBLISHED') ORDER BY version DESC LIMIT 1`)[0];
  return (await db.$queryRaw<Result[]>`SELECT version,state,winners,resolution FROM public.final_result_versions ORDER BY version DESC LIMIT 1`)[0];
}

export async function publicClientResults(db: Db, scored = false, legacyOnly = false) {
  const { event, weeks } = await schedule(db, scored,legacyOnly ? null : undefined);
  const final = await publishedFinal(db);
  return { demo: true, active: Boolean(event), prizes: event?.prizes ?? [], sponsors: event?.sponsors ?? [],
    weeks: weeks.map(({ week, publishedAt, entries }) => ({ week, publishedAt, entries: entries ?? [] })),
    winners: final?.winners ?? [] };
}

export async function publicOwnedCompetition(
  db: PrismaClient, now: number, official = false, publicationReader?: PrismaClient, officialCompetitionId?: string | null,
) {
  if (officialCompetitionId === null) return { reusable:true,demo:false,active:false as const };
  const snapshot = await db.$transaction(async (tx) => {
    const [selected] = await tx.$queryRaw<{ id:string;name:string;status:string;giftHamper:string | null }[]>`
      SELECT id,name,status,gift_hamper AS "giftHamper" FROM public.competitions WHERE status<>'DRAFT' AND deleted_at IS NULL
      AND (${officialCompetitionId ?? null}::uuid IS NULL OR id=${officialCompetitionId ?? null}::uuid)
      ORDER BY (status IN ('ACTIVE','PAUSED')) DESC,updated_at DESC,id LIMIT 1`;
    if (!selected) return official || await hasManagedCompetition(tx) ? { reusable:true,demo:!official,active:false as const } : undefined;
    const active = ["ACTIVE","PAUSED"].includes(selected.status);
    if (!active && !officialCompetitionId) return { reusable:true,demo:!official,active:false as const };
    const { event,weeks,finalRound } = await schedule(tx,true,selected.id);
    if (!event) return { reusable:true,demo:!official,active:false as const };
    const sponsors = await tx.$queryRaw<{ id:string;name:string;link:string | null }[]>`
      SELECT id,name,website AS link FROM public.competition_sponsors WHERE competition_id=${selected.id}::uuid AND visible
      ORDER BY position,id`;
    const prizes = await tx.$queryRaw<{ position:number;title:string | null;details:string | null }[]>`
      SELECT position,title,details FROM public.competition_prize_settings WHERE competition_id=${selected.id}::uuid AND visible
      AND position<=${event.winnerCount} ORDER BY position`;
    const winners = await tx.$queryRaw<{ participantId:string;version:number;prizeTitle:string | null;prizeDetails:string | null;position:number }[]>`
      SELECT p.public_id AS "participantId",a.publication_version AS version,a.prize_title AS "prizeTitle",a.prize_details AS "prizeDetails",a.position
      FROM public.competition_final_awards a JOIN public.participants p ON p.id=a.participant_id
      WHERE a.competition_id=${selected.id}::uuid AND a.publication_version=(
        SELECT max(version) FROM public.competition_final_publications WHERE competition_id=${selected.id}::uuid)
      ORDER BY a.position`;
    const openEntry = active ? await openCompetitionEntry(tx,now) : undefined;
    const entry = openEntry?.competitionId === selected.id ? openEntry : undefined;
    return { reusable:true,demo:!official,active,id:selected.id,name:selected.name,startsAt:event.startsAt,endsAt:event.endsAt,
      ...(officialCompetitionId ? { officialSeason:true as const } : {}),
      registrationOpen:Boolean(entry && !entry.final),activeRound:entry?.number,
      ...(event.revised ? { revised: true, finalSubmissionOpen: Boolean(entry?.final), finalOpensAt: event.finalOpensAt,
        finalClosesAt: event.finalClosesAt, finalShortlistAt: event.finalShortlistAt, finalShortlistLimit: event.finalShortlistLimit,
        resultsAt: event.resultsAt, finalShortlistSelectAt: event.finalShortlistSelectAt,
        finalShortlist: finalRound?.publishedAt ? { publishedAt: finalRound.publishedAt, entries: finalRound.entries ?? [] } : undefined } : {}),status:selected.status==="PAUSED" ? "PAUSED" : !active || now>=+event.endsAt ? "ENDED" : "ACTIVE",winnerCount:event.winnerCount,giftHamper:selected.giftHamper,prizeSettings:prizes,prizes:[],
      sponsors:sponsors.map(({ id,name,link }) => ({ name,link,logo:"/api/event/winners?logo="+id })),
      weeks:weeks.map(({ week,opensAt,closesAt,publishAfter,limit,publishedAt,entries }) => ({ week,opensAt,closesAt, ...(event.revised ? { publishAfter, limit } : {}), publishedAt,entries:entries ?? [] })),
      winners };
  }, { isolationLevel:"RepeatableRead" });
  if (!snapshot || !("winners" in snapshot)) return snapshot;
  const version = snapshot.winners[0]?.version;
  const consented = publicationReader && version ? await publicationReader.$queryRaw<{ participantId:string;name:string }[]>`
    SELECT p.public_id AS "participantId",p.name
    FROM public.competition_final_reviews r
    JOIN public.competition_final_awards a ON a.competition_id=r.competition_id AND a.publication_version=r.version
    JOIN public.participants p ON p.id=a.participant_id AND p.competition_id=r.competition_id
    WHERE r.competition_id=${snapshot.id}::uuid AND r.version=${version} AND r.state='PUBLISHED'
      AND EXISTS(SELECT FROM jsonb_array_elements(r.winners) w WHERE w->>'participantId'=p.public_id
        AND w->'publicNameConsented'='true'::jsonb)` : [];
  const names = new Map(consented.map(({ participantId,name }) => [participantId,name]));
  return { ...snapshot,winners:snapshot.winners.map(({ version:_version,...winner }) => ({
    ...winner,name:names.get(winner.participantId),
  })) };
}

async function entryFor(db: Db, reference: string, competitionId?: string) {
  const lookup = submissionLookup(reference);
  if (!lookup) return;
  const record = await db.submission.findFirst({ where: { ...lookup, status: "SUBMITTED", ...(competitionId ? { competitionId } : {}) },
    select: { id: true, roundId: true, participantId: true, slot: true, round: { select: { number: true } },
      participant: { select: { publicId: true } } } });
  if (!record) return;
  return { id: record.id, roundId: record.roundId, participantId: record.participantId, registrationId: record.participant.publicId,
    week: record.round.number, slot: record.slot };
}

function reference(entry: Entry) {
  return shortSubmissionId(entry.registrationId, entry.week, entry.slot);
}

async function latestScore(db: Db, id: string, judge: string) {
  return (await db.$queryRaw<Score[]>`SELECT version,marks,total,finalized,comments,reason,recorded_at AS "recordedAt"
    FROM public.final_judge_scores WHERE submission_id=${id}::uuid AND judge_id=${judge}::uuid ORDER BY version DESC LIMIT 1`)[0];
}

function scoreForDisplay(score?: Score) {
  if (!score) return;
  const criteria = (score.marks as { criteria: Record<string, number | null> }).criteria;
  return { ...score, legacy: false, finalizedAt: score.finalized ? score.recordedAt : null,
    total: score.total.div(10).toNumber(), marks: Object.fromEntries(Object.entries(criteria)
    .map(([key, mark]) => [key, mark === null ? null : mark / 10])) };
}

function contestError(status: number, code: string): never {
  throw Object.assign(new Error(code), { status, publicCode: code });
}

async function lock(db: Db) {
  await db.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('rio-client-workflow', 0))::text`;
}

async function pool(db: Db, scored = false, competitionId?: string) {
  const { event, weeks, finalRound } = await schedule(db, scored, competitionId);
  const complete = Boolean(weeks.length && weeks.every((week) => week.publishedAt) &&
    (!competitionId || (await Promise.all(weeks.map(({ id }) => shortlistState(db,id)))).every((item) => item?.state === "PUBLISHED")));
  return { event, weeks, finalRound, complete, entries: complete ? weeks.flatMap((week) => week.entries ?? []) : [] };
}

async function instagramParticipants(db: Db, competitionId: string | undefined, participantIds: string[]) {
  if (!competitionId || !participantIds.length) return [];
  return db.participant.findMany({
    where: { competitionId, publicId: { in: participantIds } },
    select: { publicId:true, instagramUsername:true, instagramProfileUrl:true, instagramStatus:true,
      instagramReviewedAt:true, instagramReviewedBy:true, instagramNotes:true, instagramConfirmedAt:true, whatsapp:true, email:true },
  });
}

async function shortlistCandidates(db: Db, week: Week, event: Schedule | undefined, competitionId?: string, skipped: readonly string[] = []) {
  const entries = await weeklyReviewRows(db,week.id,event?.revised ? revisedScale : scale);
  const candidates = entries.flatMap(({value,submissionId,participantId}) => value && submissionId ? [{...value,submissionId,participantId}] : []);
  const ids = [...new Set(candidates.map(({participantId})=>participantId))];
  const statuses = event?.instagramRequired && ids.length ? await db.participant.findMany({
    where:{competitionId,publicId:{in:ids}}, select:{publicId:true,instagramStatus:true},
  }) : [];
  const statusById = new Map(statuses.map(({publicId,instagramStatus})=>[publicId,instagramStatus]));
  const excluded = new Set(skipped);
  const eligible = event?.instagramRequired ? candidates.filter(({participantId})=>
    statusById.has(participantId) && statusById.get(participantId) !== "NOT_FOLLOWING" && !excluded.has(participantId)) : candidates;
  return { entries, statuses, statusById, original:recommendShortlist(candidates,week.limit), eligible:recommendShortlist(eligible,eligible.length) };
}

async function finalRanking(db: Db, scored = false, competitionId?: string, admin = false) {
  const state = await pool(db, scored, competitionId);
  if (state.event?.revised) {
    const round = state.finalRound;
    const rows = round ? await weeklyReviewRows(db, round.id, revisedScale) : [];
    const candidates = rows.flatMap(({ value,submissionId,participantId }) =>
      value && submissionId ? [{ ...value, entryId: submissionId, participantId }] : []);
    const published = round ? await shortlistState(db, round.id, true) : undefined;
    const latest = round ? await shortlistState(db, round.id) : undefined;
    const qualified = new Set(state.weeks.flatMap(({ entries }) => (entries ?? []).map(({ participantId }) => participantId)));
    const profiles = state.event.instagramRequired && admin ? await instagramParticipants(db,competitionId,[...new Set(rows.map(({participantId})=>participantId))]) : [];
    const verified = new Set(profiles.filter(({instagramStatus})=>instagramStatus === "VERIFIED").map(({publicId})=>publicId));
    const awardEntries = published?.entries ?? [];
    return { ...state, complete: latest?.state === "PUBLISHED",
      entries: rows.flatMap(({ participantId, submissionId }) => submissionId ? [{ participantId, submissionId }] : []),
      pending: rows.length - candidates.length, finalized: candidates.map(({ entryId }) => entryId),
      eligibleFinalCount: qualified.size, ranking: rankFinalized(candidates, 1),
      profiles, awardRanking: rankFinalized(awardEntries.filter(({participantId})=>!state.event?.instagramRequired || !admin || verified.has(participantId))
        .map(({ submissionId, ...result }) => ({ ...result, entryId: submissionId })), 1) };
  }
  if (scored) {
    const snapshots = state.complete ? await Promise.all(state.weeks.map(({ id }) => shortlistState(db,id,true))) : [];
    const results = snapshots.flatMap((snapshot) => snapshot?.entries ?? []);
    return { ...state, finalized: results.map(({ submissionId }) => submissionId), pending: 0,
      ranking: rankFinalized(results.map(({ submissionId, ...row }) => ({ ...row, entryId: submissionId })), 1) };
  }
  const ids = state.entries.map(({ submissionId }) => submissionId);
  const entries = ids.length ? await db.submission.findMany({ where: { status: "SUBMITTED", OR: ids.flatMap((id) => submissionLookup(id) ?? []) },
    select: { id: true, slot: true, round: { select: { number: true } }, participant: { select: { publicId: true } } } }) : [];
  const rows = entries.length ? await db.$queryRaw<(Score & { submissionId: string })[]>`
    SELECT s0.id AS "submissionId",v.version,v.marks,v.total,v.finalized,v.comments,v.reason,v.recorded_at AS "recordedAt"
    FROM public.submissions s0
    JOIN public.judging_assignments a ON a.round_id=s0.round_id
    JOIN public.judges j ON j.id=a.judge_id AND j.active
    JOIN LATERAL (SELECT * FROM public.final_judge_scores f WHERE f.submission_id=s0.id AND f.judge_id=a.judge_id ORDER BY f.version DESC LIMIT 1) v ON v.finalized
    WHERE s0.id=ANY(${entries.map(({ id }) => id)}::uuid[])
      AND ((SELECT count(*) FROM public.judging_assignments aa JOIN public.judges jj ON jj.id=aa.judge_id AND jj.active WHERE aa.round_id=s0.round_id)=1)` : [];
  const byId = new Map(rows.map((score) => [score.submissionId, score]));
  const finalized = entries.flatMap((entry) => {
    const score = byId.get(entry.id);
    const criteria = score && criterionUnits(score.marks);
    const entryId = shortSubmissionId(entry.participant.publicId, entry.round.number, entry.slot);
    return criteria && score && entryId ? [{ participantId: entry.participant.publicId, entryId, criteria, sum: score.total.mul(100).toNumber() }] : [];
  });
  return { ...state, finalized: finalized.map(({ entryId }) => entryId), pending: ids.length - finalized.length, ranking: rankFinalized(finalized, 1) };
}

export class ScheduleInputError extends Error {
  constructor(readonly field: string, message: string) { super(message); }
}

export function workflowSchedule(input: unknown, existingDeadline?: number) {
  const invalid = (field: string, message: string): never => { throw new ScheduleInputError(field, message); };
  if (!input || typeof input !== "object") return invalid("schedule", "Enter the competition schedule.");
  const value = input as Record<string, unknown>;
  if (value.revised !== undefined && typeof value.revised !== "boolean") invalid("revised", "Choose a competition workflow.");
  const revised = value.revised === true;
  function instant(time: unknown, field: string) {
    if (typeof time !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,3})?)?(?:Z|[+-]\d\d:\d\d)$/.test(time)) {
      return invalid(field,"Enter a valid date and time.");
    }
    const date = new Date(time);
    const calendarDay = new Date(time.slice(0,10) + "T12:00:00Z");
    if (!Number.isFinite(+date) || !Number.isFinite(+calendarDay) || calendarDay.toISOString().slice(0,10) !== time.slice(0,10)) {
      return invalid(field,"Enter a valid date and time.");
    }
    return date;
  }
  const startsAt = instant(value.startsAt,"startsAt");
  const endsAt = instant(value.endsAt,"endsAt");
  const finalOpensAt = instant(value.finalOpensAt,"finalOpensAt");
  const finalClosesAt = instant(value.finalClosesAt,"finalClosesAt");
  const resultsAt = instant(value.resultsAt,"resultsAt");
  const accessUntil = value.accessUntil === undefined ? existingDeadline === undefined ? undefined : new Date(existingDeadline) :
    existingDeadline === undefined ? invalid("accessUntil","Demo access can only be edited in the isolated demo.") : instant(value.accessUntil,"accessUntil");
  if (endsAt <= startsAt) invalid("endsAt","Competition end must be after competition start.");
  if (accessUntil && endsAt > accessUntil) invalid("endsAt","Competition end exceeds the demo access deadline.");
  if (finalOpensAt <= startsAt) invalid("finalOpensAt","Final award review must open after the competition starts.");
  if (finalClosesAt <= finalOpensAt) invalid("finalClosesAt","Final award review closing time must be after its opening time.");
  if (resultsAt < finalClosesAt) invalid("resultsAt","Final announcement cannot open before final award review closes.");
  if (!revised && resultsAt >= endsAt) invalid("resultsAt","Final announcement must open before the competition ends.");
  if (revised && finalClosesAt > endsAt) invalid("finalClosesAt", "Final submissions must close by the competition end.");
  const finalReviewOpensAt = revised ? instant(value.finalReviewOpensAt, "finalReviewOpensAt") : null;
  const finalShortlistAt = revised ? instant(value.finalShortlistAt, "finalShortlistAt") : null;
  const finalShortlistSelectAt = revised ? value.finalShortlistSelectAt
    ? instant(value.finalShortlistSelectAt, "finalShortlistSelectAt") : finalShortlistAt : null;
  if (finalShortlistSelectAt && (finalShortlistSelectAt < finalClosesAt || finalShortlistSelectAt > finalShortlistAt!)) {
    invalid("finalShortlistSelectAt", "Selection opens after final submissions close and by final shortlist publication.");
  }
  if (finalReviewOpensAt && (finalReviewOpensAt < finalOpensAt || finalReviewOpensAt > finalShortlistSelectAt!)) {
    invalid("finalReviewOpensAt", "Final judging must open during the final round or before final shortlist publication.");
  }
  if (finalShortlistAt && (finalShortlistAt < finalClosesAt || finalShortlistAt > resultsAt)) {
    invalid("finalShortlistAt", "The final shortlist must open after submissions close and by the winner announcement.");
  }
  const finalEntryPolicy = revised ? value.finalEntryPolicy ?? "PENDING" : "DAILY";
  if (finalEntryPolicy !== "DAILY" && finalEntryPolicy !== "ONCE" && finalEntryPolicy !== "PENDING") invalid("finalEntryPolicy", "Choose a final-round entry allowance.");
  if (!Array.isArray(value.weeks) || !value.weeks.length || value.weeks.length > 52) return invalid("weeks","Include all configured rounds.");
  const weeks = [];
  let previousClose = startsAt;
  for (const [index, week] of value.weeks.entries()) {
    const number = index+1;
    if (week?.week !== number) invalid("weeks","Include configured rounds in order.");
    const opensAt = instant(week.opensAt,"opens-"+number);
    const closesAt = instant(week.closesAt,"closes-"+number);
    const publishAfter = instant(week.publishAfter,"publishes-"+number);
    if (opensAt < previousClose) invalid("opens-"+number,index ? `Week ${number} overlaps Week ${index}.` : "Week 1 cannot open before the competition starts.");
    if (closesAt <= opensAt) invalid("closes-"+number,`Week ${number} must close after opening.`);
    if (revised && closesAt > finalOpensAt) invalid("closes-"+number, "General rounds must close before the final round.");
    if (closesAt > endsAt) invalid("closes-"+number,`Week ${number} must close by the competition end.`);
    if (publishAfter < closesAt) invalid("publishes-"+number,`Week ${number} shortlist publication cannot be before submissions close.`);
    if (publishAfter > finalOpensAt) invalid("publishes-"+number,`Week ${number} shortlist publication must open by the start of final award review.`);
    if (!Number.isInteger(week.limit) || week.limit < 1 || week.limit > 10000) invalid("limit-"+number,"Enter a whole number from 1 to 10,000.");
    weeks.push({ week: number, opensAt, closesAt, publishAfter, limit: week.limit as number });
    previousClose = closesAt;
  }
  const winnerCount = value.winnerCount;
  if (winnerCount !== undefined && (typeof winnerCount !== "number" || !Number.isInteger(winnerCount) || winnerCount < 1 || winnerCount > 20)) {
    invalid("winnerCount","Enter a whole number from 1 to 20.");
  }
  const finalShortlistLimit = revised ? Number(value.finalShortlistLimit) : null;
  if (finalShortlistLimit !== null && (!Number.isSafeInteger(finalShortlistLimit) || finalShortlistLimit < Number(winnerCount ?? 1) || finalShortlistLimit > 10000)) {
    invalid("finalShortlistLimit","Enter a shortlist count between the prize count and 10,000.");
  }
  function httpUrl(value: unknown) {
    if (typeof value !== "string" || value.length >= 500) return false;
    try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password; }
    catch { return false; }
  }
  const text = (entry: unknown, length: number) => typeof entry === "string" && entry.trim().length > 0 && entry.length <= length && !entry.includes("\0");
  const prizes = value.prizes ?? [];
  const sponsors = value.sponsors ?? [];
  if (!Array.isArray(prizes) || prizes.length > 20 || prizes.some((prize) => !text(prize, 240))) return invalid("prizes","Enter up to 20 prize descriptions of 240 characters each.");
  if (
      !Array.isArray(sponsors) || sponsors.length > 30 || sponsors.some((entry) =>
        !entry || !text(entry.name, 100) || !httpUrl(entry.logo) || (entry.link !== undefined && !httpUrl(entry.link)))) return invalid("sponsors","Enter a valid sponsor list with HTTPS links.");
  return { startsAt, endsAt, finalOpensAt, finalClosesAt, resultsAt, accessUntil, revised, finalEntryPolicy, finalReviewOpensAt, finalShortlistAt, finalShortlistSelectAt, finalShortlistLimit, winnerCount: winnerCount as number | undefined, weeks, prizes,
    sponsors: sponsors.map(({ name, logo, link }) => ({ name, logo, ...(link ? { link } : {}) })) };
}

export function clientWorkflowRoutes(db: PrismaClient, now: () => number, deadline?: number,
  policy?: { publish: boolean; certificates: string; count?: number | null }, scored = false, owned = false, official = false) {
  const router = Router();
  const body = json({ limit: "8kb", inflate: false });
  const staff = (response: import("express").Response) => response.locals.staff as StaffIdentity;
  const active = async (connection: Db = db) => deadline === undefined || now() < (owned ? deadline : await demoAccessDeadline(connection, deadline));
  const scope = (response: import("express").Response) => response.locals.competitionId as string | undefined;
  const defaultWinnerCount = policy?.count === null ? 0 : policy?.count ?? 3;
  if (owned) router.get("/workflow/instagram/:reference", async (request,response) => {
    const competitionId = scope(response);
    if (staff(response).role !== "ADMIN" || !competitionId) return response.sendStatus(403);
    const [profile] = await instagramParticipants(db,competitionId,[request.params.reference]);
    if (!profile) return response.sendStatus(404);
    const history = await db.$queryRaw`
      SELECT h.status,h.profile_url AS "profileUrl",h.reviewed_by AS "reviewedBy",
        h.reviewed_at AS "reviewedAt",h.notes FROM public.instagram_verification_history h
      JOIN public.participants p ON p.id=h.participant_id AND p.competition_id=h.competition_id
      WHERE h.competition_id=${competitionId}::uuid AND p.public_id=${request.params.reference} ORDER BY h.id DESC LIMIT 100`;
    return response.json({ profile, history });
  });
  if (owned) router.post("/workflow/instagram/:reference", body, async (request,response) => {
    const actor = staff(response);
    const competitionId = scope(response);
    if (actor.role !== "ADMIN" || !competitionId) return response.sendStatus(403);
    const { status, notes, profileUrl, expectedReviewedAt } = request.body ?? {};
    const instagram = profileUrl === undefined ? undefined : normalizeInstagramProfile(profileUrl);
    if (!["PENDING","VERIFIED","NOT_FOLLOWING"].includes(status) || typeof notes !== "string" || notes.length > 1000 ||
        notes.includes("\0") || (profileUrl !== undefined && !instagram) ||
        (expectedReviewedAt !== null && typeof expectedReviewedAt !== "string")) return response.sendStatus(422);
    const replacements = await db.$transaction(async (tx) => {
      await lock(tx);
      const {event,weeks,finalRound} = await schedule(tx,true,competitionId);
      if (!event || !["ACTIVE","PAUSED"].includes(event.status ?? "")) contestError(409,"COMPETITION_READ_ONLY");
      const [profile] = await instagramParticipants(tx,competitionId,[request.params.reference]);
      if (!profile) contestError(404,"NOT_FOUND");
      if ((profile.instagramReviewedAt?.toISOString() ?? null) !== expectedReviewedAt) contestError(409,"INSTAGRAM_REVIEW_CHANGED");
      const profileChanged = Boolean(instagram && instagram.url !== profile.instagramProfileUrl);
      const nextStatus = profileChanged ? "PENDING" : status;
      if (nextStatus === "VERIFIED" && (!profile.instagramProfileUrl || !profile.instagramConfirmedAt)) contestError(422,"INSTAGRAM_PROFILE_REQUIRED");
      const reviewedAt = new Date(Math.max(now(),(profile.instagramReviewedAt?.getTime() ?? -1)+1));
      const updated = await tx.participant.update({
        where:{publicId:profile.publicId,competitionId},
        data:{ ...(instagram ? {instagramProfileUrl:instagram.url,instagramUsername:instagram.username} : {}),
          instagramStatus:nextStatus,instagramReviewedBy:actor.email,instagramReviewedAt:reviewedAt,instagramNotes:notes.trim() || null },
        select:{id:true,instagramProfileUrl:true},
      });
      await tx.$executeRaw`INSERT INTO public.instagram_verification_history
        (competition_id,participant_id,status,profile_url,reviewed_by,reviewed_at,notes)
        VALUES (${competitionId}::uuid,${updated.id}::uuid,${nextStatus},${updated.instagramProfileUrl},${actor.email},${reviewedAt},${notes.trim() || null})`;
      const changes: {round:number;removed:string[];added:string[];suggested:string[];reason:string}[] = [];
      if (event.instagramRequired && nextStatus === "NOT_FOLLOWING") for (const week of finalRound ? [...weeks,finalRound] : weeks) {
        const current = await shortlistState(tx,week.id);
        const removed = current?.entries.filter(entry=>entry.participantId===profile.publicId) ?? [];
        if (!current || current.state === "PUBLISHED" || !removed.length) continue;
        const { eligible } = await shortlistCandidates(tx,week,event,competitionId,current.skipped);
        const retained = current.entries.filter(entry=>entry.participantId!==profile.publicId);
        const replacement = eligible.recommended.find(entry=>!retained.some(saved=>saved.participantId===entry.participantId));
        const picked = replacement ? [...retained,replacement] : retained;
        await tx.$executeRaw`INSERT INTO public.scored_shortlist_versions
          (round_id,version,state,entries,recorded_by,automatic,skipped_participants)
          VALUES (${week.id}::uuid,${current.version+1},'REVIEW',${JSON.stringify(picked)}::jsonb,${actor.email},${current.automatic},${current.skipped}::text[])`;
        changes.push({round:week.week,removed:removed.map(({submissionId})=>submissionId),
          added:replacement ? [replacement.submissionId] : [],suggested:[],reason:"Instagram status changed to Not Following."});
      }
      return changes;
    });
    return response.json({ replacements });
  });
  router.post("/workflow/schedule", body, async (request, response) => {
    if (staff(response).role !== "ADMIN" || scope(response)) return response.sendStatus(403);
    await db.$transaction(async (tx) => {
      await lock(tx);
      const current = await schedule(tx, scored);
      const appliedDeadline = current.event?.accessUntil?.getTime() ?? deadline;
      if (appliedDeadline !== undefined && now() >= appliedDeadline && request.body?.accessUntil === undefined) {
        throw new ScheduleInputError("accessUntil","Enter a future demo access deadline.");
      }
      const input = workflowSchedule(request.body, appliedDeadline);
      if (input.accessUntil && +input.accessUntil <= now() && request.body?.accessUntil !== undefined) {
        throw new ScheduleInputError("accessUntil","Enter a future demo access deadline.");
      }
      if (current.weeks.some(({ week,publishedAt,pending,total,opensAt,closesAt,publishAfter,limit }) => {
        if (!scored && pending !== total) return true;
        if (!publishedAt) return false;
        const next = input.weeks.find((item) => item.week === week);
        return !next || +next.opensAt !== +opensAt || +next.closesAt !== +closesAt ||
          +next.publishAfter !== +publishAfter || next.limit !== limit;
      })) contestError(409, "SCHEDULE_LOCKED");
      const rounds = await tx.round.findMany({ where: { number: { in: input.weeks.map(({ week }) => week) } },
        select: { id: true, number: true, status: true } });
      if (rounds.length !== input.weeks.length || current.weeks.some(({ week }) => week > input.weeks.length)) contestError(409, "ROUNDS_SETUP_REQUIRED");
      if (await tx.submission.count({ where: { status: "RESERVED" } })) contestError(409, "UPLOAD_IN_PROGRESS");
      await tx.$executeRaw`INSERT INTO public.competition_workflow(id,starts_at,ends_at,final_opens_at,final_closes_at,results_at,prizes,sponsors,demo_access_until,winner_count)
        VALUES(true,${input.startsAt},${input.endsAt},${input.finalOpensAt},${input.finalClosesAt},${input.resultsAt},${JSON.stringify(input.prizes)}::jsonb,${JSON.stringify(input.sponsors)}::jsonb,
          ${request.body?.accessUntil === undefined ? current.event?.accessUntil ?? null : input.accessUntil ?? null},${input.winnerCount ?? current.event?.winnerCount ?? null})
        ON CONFLICT(id) DO UPDATE SET starts_at=excluded.starts_at,ends_at=excluded.ends_at,final_opens_at=excluded.final_opens_at,
        final_closes_at=excluded.final_closes_at,results_at=excluded.results_at,prizes=excluded.prizes,sponsors=excluded.sponsors,
        demo_access_until=excluded.demo_access_until,winner_count=excluded.winner_count`;
      for (const week of input.weeks) {
        const round = rounds.find(({ number }) => number === week.week)!;
        await tx.$executeRaw`UPDATE public.rounds SET opens_at=${week.opensAt},closes_at=${week.closesAt},status=CASE
          WHEN closes_at <= now() AND status='CLOSED' AND ${week.closesAt} > now() THEN 'PLANNED'::"RoundStatus" ELSE status END
          WHERE id=${round.id}::uuid`;
        await tx.$executeRaw`INSERT INTO public.competition_workflow_rounds(round_id,shortlist_limit,publish_after)
          VALUES(${round.id}::uuid,${week.limit},${week.publishAfter})
          ON CONFLICT(round_id) DO UPDATE SET shortlist_limit=excluded.shortlist_limit,publish_after=excluded.publish_after`;
      }
    });
    return response.json({ ok: true });
  });
  router.get("/workflow", async (_request, response) => {
    const actor = staff(response);
    const data = await db.$transaction((tx) => finalRanking(tx,scored,scope(response),actor.role === "ADMIN"), { isolationLevel: "RepeatableRead" });
    const effectiveDeadline = data.event?.accessUntil?.getTime() ?? deadline;
    const isActive = (!scope(response) || ["ACTIVE","PAUSED"].includes(data.event?.status ?? "")) && (effectiveDeadline === undefined || now() < effectiveDeadline);
    const assigned = actor.role === "JUDGE" ? await db.judgingAssignment.findMany({ where: { judgeId: actor.id }, select: { roundId: true } }) : undefined;
    const weeks = assigned ? data.weeks.filter((week) => assigned.some(({ roundId }) => roundId === week.id)) : data.weeks;
    const publication = actor.role === "ADMIN" ? await finalReview(db,scope(response)) : undefined;
    const finalVisible = data.finalRound && (!assigned || assigned.some(({ roundId }) => roundId === data.finalRound?.id)) ? data.finalRound : undefined;
    const finalPool = data.event?.revised
      ? finalVisible && (!assigned || now() >= +(data.event.finalReviewOpensAt ?? data.event.finalClosesAt)) ? data.entries : []
      : actor.role === "JUDGE" ? weeks.flatMap((week) => data.complete ? week.entries ?? [] : []) : data.entries;
    const finalized = new Set(data.finalized);
    const progress = scored ? await Promise.all(weeks.map(async (week) => {
      const showEligible = data.event?.instagramRequired && actor.role === "ADMIN";
      const shortlist = showEligible ? await shortlistCandidates(db,week,data.event,scope(response)) : undefined;
      const rows = shortlist?.entries ?? await weeklyReviewRows(db,week.id,data.event?.revised ? revisedScale : scale);
      const eligible = shortlist?.eligible.rows.length ?? new Set(rows.filter((row) => row.value).map(({ participantId }) => participantId)).size;
      const completed = rows.filter(({ value }) => value).length;
      const pending = rows.length-completed;
      const publication = await shortlistState(db,week.id);
      const canPublish = isActive && Boolean(policy?.publish) && pending === 0 && now() >= Math.max(+week.publishAfter,+week.closesAt);
      return { ...week, total: rows.length, completed, pending, eligible, shortlisted: Math.min(eligible,week.limit), publicationState: publication?.state,
        submissionStatus: week.roundStatus === "CLOSED" || now() >= +week.closesAt ? "Submissions Closed" :
          now() < +week.opensAt ? "Submissions Scheduled" : "Submissions Open",
        canPublish, judgingStatus: !rows.length ? "No submissions yet" :
          pending === 0 ? "Judging Completed" : completed ? "Judging in Progress" : "Judging Pending" };
    })) : weeks;
    const names = scored && actor.role === "ADMIN" && data.ranking.length ? await db.participant.findMany({
      where: { ...(owned ? {competitionId:scope(response) ?? null} : {}), publicId: { in: data.ranking.map(({ participantId }) => participantId) } },
      select: { name: true, publicId: true },
    }) : [];
    const finalShortlist = finalVisible && actor.role === "ADMIN" ? await shortlistState(db, finalVisible.id, true) : undefined;
    response.json({ event: data.event, weeks: progress, scored, finalPool,
      ...(data.event?.revised ? { revised: true, finalRound: finalVisible, eligibleFinalCount: "eligibleFinalCount" in data ? data.eligibleFinalCount : 0,
        finalShortlist: finalShortlist?.entries ?? [], finalShortlistPublished: Boolean(finalShortlist) } : {}),
      pendingFinal: finalPool.filter(({ submissionId }) => !finalized.has(submissionId)).length,
      competitionId:scope(response),winnerCount:data.event?.winnerCount ?? defaultWinnerCount, deadline: owned || effectiveDeadline === undefined ? null : new Date(effectiveDeadline),
      canEditSchedule: actor.role === "ADMIN" && !owned,
      canEditOwnedSchedule: actor.role === "ADMIN" && owned && Boolean(data.event &&
        ["ACTIVE","PAUSED"].includes(data.event.status ?? "") && now()<+data.event.endsAt),
      entryWeeks: scored && actor.role === "ADMIN" ? Object.fromEntries(weeks.flatMap((week) =>
        (week.entries ?? []).map(({ submissionId }) => [submissionId,week.week])).concat(finalVisible && data.event?.revised
          ? data.entries.map(({ submissionId }) => [submissionId,finalVisible.week]) : [])) : undefined,
      ...(data.event?.revised && "awardRanking" in data && data.awardRanking && actor.role === "ADMIN"
        ? { awardRanking: data.awardRanking.map(({ sum: _sum, criteria: _criteria, ...row }) => ({
          ...row, name: names.find(({ publicId }) => publicId === row.participantId)?.name,
        })) } : {}),
      instagramProfiles: actor.role === "ADMIN" && "profiles" in data ? data.profiles : undefined,
      ranking: actor.role === "ADMIN" ? data.ranking.map(({ sum: _sum, criteria: _criteria, ...row }) => ({
        ...row, name: names.find(({ publicId }) => publicId === row.participantId)?.name,
      })) : [], publication,
      canAssign: isActive && data.complete && Boolean(data.event && now() >= +(data.event.revised ? data.event.finalShortlistAt! : scored ? data.event.finalOpensAt : data.event.finalClosesAt)),
      canPublishFinal: isActive && Boolean(policy?.publish && data.event && now() >= +data.event.resultsAt && (owned || now() < +data.event.endsAt)),
      published: actor.role === "ADMIN" ? (await publishedFinal(db,scope(response)))?.winners ?? [] : undefined });
  });
  router.get("/workflow/entry/:reference", async (request, response) => {
    const actor = staff(response);
    const entry = await entryFor(db, request.params.reference,scope(response));
    if (!entry || actor.role === "JUDGE" && !await db.judgingAssignment.findUnique({
      where: { roundId_judgeId: { roundId: entry.roundId, judgeId: actor.id } }, select: { roundId: true },
    })) return response.sendStatus(404);
    const { event, weeks, finalRound, complete, entries } = await pool(db,scored,scope(response));
    const week = (finalRound?.id === entry.roundId ? finalRound : weeks.find(({ id }) => id === entry.roundId));
    if (scored) {
      const assigned = await db.judgingAssignment.findMany({ where: { roundId: entry.roundId }, select: { judgeId: true, judge: { select: { active:true } } } });
      const judge = assigned.find(({ judge }) => judge.active)?.judgeId;
      const score = judge ? await currentWeeklyScore(db,entry.id,judge) : undefined;
      const history = await db.$queryRaw<{ version: number; total: Prisma.Decimal; reason: string | null; recordedAt: Date }[]>`
        SELECT version,total,reason,recorded_at AS "recordedAt" FROM public.weekly_score_revisions
        WHERE submission_id=${entry.id}::uuid AND finalized AND (${actor.role === "ADMIN"} OR judge_id::text=${actor.role === "JUDGE" ? actor.id : ""})
        ORDER BY recorded_at DESC,version DESC LIMIT 30`;
      const [correction] = owned ? await db.$queryRaw<{ judgeId:string;version:number;reason:string;total:Prisma.Decimal }[]>`
        SELECT judge_id AS "judgeId",base_version AS version,reason,total FROM public.competition_score_corrections
        WHERE submission_id=${entry.id}::uuid AND approved_at IS NULL` : [];
      return response.json({ rubric: event?.revised ? revisedRubric : rubric, scale: event?.revised ? revisedScale : scale, final: Boolean(week?.final), status: score?.finalized ? "Scored" : score ? "Draft Score" : "Pending Review",
        correction:correction && (actor.role === "ADMIN" || correction.judgeId === actor.id) ?
          { ...correction,total:correction.total.div(10).toNumber() } : undefined,
        canScore: actor.role === "JUDGE" && await active() && Boolean(week && event && now() >= +(week.final ? event.finalReviewOpensAt! : event.startsAt) && (owned || now() < +event.endsAt)),
        score: actor.role === "JUDGE" && judge === actor.id ? scoreForDisplay(score) : undefined,
        scores: actor.role === "ADMIN" && score ? [scoreForDisplay(score)] : [],
        history: history.map((item) => ({ ...item,total:item.total.div(10).toNumber() })) });
    }
    const [review] = await db.$queryRaw<{ shortlisted: boolean }[]>`SELECT shortlisted FROM public.shortlist_reviews WHERE submission_id=${entry.id}::uuid`;
    const eligible = complete && entries.some(({ submissionId }) => submissionId === reference(entry));
    const mine = actor.role === "JUDGE" && eligible ? await latestScore(db, entry.id, actor.id) : undefined;
    const scores = actor.role === "ADMIN" && eligible ? await db.$queryRaw<(Score & { judgeId: string })[]>`
      SELECT DISTINCT ON (judge_id) judge_id AS "judgeId",version,marks,total,finalized,comments,reason,recorded_at AS "recordedAt"
      FROM public.final_judge_scores WHERE submission_id=${entry.id}::uuid ORDER BY judge_id,version DESC` : [];
    const history = eligible ? await db.$queryRaw<{ version: number; total: Prisma.Decimal; reason: string | null; recordedAt: Date }[]>`
      SELECT version,total,reason,recorded_at AS "recordedAt" FROM public.final_judge_scores
      WHERE submission_id=${entry.id}::uuid AND finalized AND (${actor.role === "ADMIN"} OR judge_id::text=${actor.role === "JUDGE" ? actor.id : ""})
      ORDER BY recorded_at DESC,version DESC LIMIT 30` : [];
    response.json({ rubric, status: !review ? "Pending Review" : review.shortlisted ? "Shortlisted" : "Not Shortlisted",
      shortlisted: week?.shortlisted ?? 0, limit: week?.limit, eligible,
      canShortlist: await active() && actor.role === "JUDGE" && Boolean(week && event && !week.publishedAt && now() >= +week.opensAt && now() < +event.finalClosesAt),
      canScore: await active() && actor.role === "JUDGE" && eligible && Boolean(event && now() >= +event.finalOpensAt &&
        (now() < +event.finalClosesAt || mine?.finalized && now() < +event.endsAt)),
      score: scoreForDisplay(mine),
      scores: scores.map(scoreForDisplay), history: history.map((item) => ({ ...item, total: item.total.div(10).toNumber() })) });
  });
  router.post("/workflow/entry/:reference", body, async (request, response) => {
    const actor = staff(response);
    if (actor.role !== "JUDGE" || !(await active())) return response.sendStatus(403);
    const saved = await db.$transaction(async (tx) => {
      await lock(tx);
      if (!(await active(tx))) contestError(403, "DEMO_ENDED");
      const entry = await entryFor(tx, request.params.reference,scope(response));
      if (!entry) contestError(404, "NOT_FOUND");
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`rio-judging-week:${entry.roundId}`},0))::text`;
      if (!await tx.judgingAssignment.findUnique({ where: { roundId_judgeId: { roundId: entry.roundId, judgeId: actor.id } }, select: { roundId: true } })) {
        contestError(404,"NOT_FOUND");
      }
      const judge = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM public.judges WHERE id=${actor.id}::uuid AND active AND session_version=${actor.version} FOR UPDATE`;
      if (!judge.length) contestError(401, "AUTH_REQUIRED");
      const { event, weeks, finalRound, complete, entries } = await pool(tx,scored,scope(response));
      const week = (finalRound?.id === entry.roundId ? finalRound : weeks.find(({ id }) => id === entry.roundId));
      if (!event || !week || owned && !["ACTIVE","PAUSED"].includes(event.status ?? "")) contestError(409, "WORKFLOW_NOT_CONFIGURED");
      const action = request.body?.action;
      if (scored) {
        if (action !== "score" || now() < +(week.final ? event.finalReviewOpensAt! : event.startsAt) || !owned && now() >= +event.endsAt) contestError(409,"WEEKLY_JUDGING_CLOSED");
        const input = scoreInput(request.body, event.revised ? revisedScale : scale);
        if (!input) contestError(422,"INVALID_SCORE");
        const current = await currentWeeklyScore(tx,entry.id,actor.id);
        if ((current?.version ?? 0) !== input.version) contestError(409,"SCORE_CHANGED");
        const reason = typeof request.body.reason === "string" ? request.body.reason.trim() : "";
        if (reason.length > 1000 || reason.includes("\0") || current?.finalized && (!input.finalize || reason.length < 10)) {
          contestError(422,"REVISION_REASON_REQUIRED");
        }
        if (owned && await shortlistState(tx,entry.roundId,true)) {
          if (!current?.finalized || !input.finalize || reason.length<10) contestError(422,"REVISION_REASON_REQUIRED");
          const inserted = await tx.$executeRaw`INSERT INTO public.competition_score_corrections
            (submission_id,judge_id,base_version,marks,total,comments,reason)
            VALUES(${entry.id}::uuid,${actor.id}::uuid,${input.version},${JSON.stringify(input.marks)}::jsonb,${input.total},${input.comments},${reason})
            ON CONFLICT DO NOTHING`;
          if (!inserted) contestError(409,"RESULT_CHANGED");
          return scoreForDisplay(current);
        }
        await tx.$executeRaw`INSERT INTO public.weekly_score_revisions(submission_id,judge_id,version,marks,total,comments,finalized,reason)
          VALUES (${entry.id}::uuid,${actor.id}::uuid,${input.version+1},${JSON.stringify(input.marks)}::jsonb,${input.total},${input.comments},${input.finalize},${reason || null})`;
        const shortlist = await shortlistState(tx,entry.roundId);
        if (shortlist && (shortlist.state !== "REVIEW" || shortlist.entries.length)) {
          await tx.$executeRaw`INSERT INTO public.scored_shortlist_versions(round_id,version,state,entries,recorded_by)
            VALUES(${entry.roundId}::uuid,${shortlist.version+1},'REVIEW','[]',${actor.id})`;
        }
        await tx.judgingWeek.updateMany({ where: { roundId: entry.roundId, lockedAt: null }, data: { lockedAt: new Date(now()) } });
        return scoreForDisplay(await currentWeeklyScore(tx,entry.id,actor.id));
      }
      if (action === "shortlist" || action === "remove") {
        if (week.publishedAt || now() < +week.opensAt || now() >= +event.finalClosesAt) contestError(409, "SHORTLIST_CLOSED");
        const flag = action === "shortlist";
        const existing = await tx.$queryRaw<{ submissionId: string }[]>`SELECT submission_id AS "submissionId" FROM public.shortlist_reviews
          WHERE round_id=${entry.roundId}::uuid AND participant_id=${entry.participantId}::uuid AND shortlisted`;
        if (flag && !existing.length && week.shortlisted >= week.limit) contestError(409, "SHORTLIST_LIMIT");
        if (flag) await tx.$executeRaw`UPDATE public.shortlist_reviews SET shortlisted=false,reviewed_by=${actor.id}::uuid,reviewed_at=now()
          WHERE round_id=${entry.roundId}::uuid AND participant_id=${entry.participantId}::uuid AND shortlisted AND submission_id<>${entry.id}::uuid`;
        await tx.$executeRaw`INSERT INTO public.shortlist_reviews(submission_id,round_id,participant_id,shortlisted,reviewed_by)
          VALUES(${entry.id}::uuid,${entry.roundId}::uuid,${entry.participantId}::uuid,${flag},${actor.id}::uuid)
          ON CONFLICT(submission_id) DO UPDATE SET shortlisted=excluded.shortlisted,reviewed_by=excluded.reviewed_by,reviewed_at=now()`;
        await tx.judgingWeek.updateMany({ where: { roundId: entry.roundId, lockedAt: null }, data: { lockedAt: new Date(now()) } });
        return;
      }
      const current = await latestScore(tx, entry.id, actor.id);
      if (action !== "score" || !complete || now() < +event.finalOpensAt ||
          now() >= +event.finalClosesAt && (!current?.finalized || now() >= +event.endsAt) ||
          !entries.some(({ submissionId }) => submissionId === reference(entry))) contestError(409, "FINAL_JUDGING_CLOSED");
      const input = scoreInput(request.body);
      if (!input) contestError(422,"INVALID_SCORE");
      if ((current?.version ?? 0) !== input.version) contestError(409,"SCORE_CHANGED");
      const reason = typeof request.body.reason === "string" ? request.body.reason.trim() : "";
      if (current?.finalized && (!input.finalize || reason.length < 10 || reason.length > 1000 || reason.includes("\0"))) contestError(422,"REVISION_REASON_REQUIRED");
      await tx.$executeRaw`INSERT INTO public.final_judge_scores(submission_id,judge_id,version,marks,total,comments,finalized,reason)
        VALUES(${entry.id}::uuid,${actor.id}::uuid,${input.version + 1},${JSON.stringify(input.marks)}::jsonb,${input.total},${input.comments},${input.finalize},${reason || null})`;
      const [result] = await tx.$queryRaw<Result[]>`SELECT version,state,winners,resolution FROM public.final_result_versions ORDER BY version DESC LIMIT 1`;
      if (result) await tx.$executeRaw`INSERT INTO public.final_result_versions(version,state,winners,resolution,recorded_by)
        VALUES(${result.version + 1},'DRAFT','[]','',${actor.id})`;
      return scoreForDisplay(await latestScore(tx, entry.id, actor.id));
    });
    response.json(saved ?? { ok: true });
  });
  if (owned) router.post("/workflow/entry/:reference/approve-correction",body,async (request,response) => {
    const actor = staff(response);
    if (actor.role !== "ADMIN" || !(await active())) return response.sendStatus(403);
    await db.$transaction(async (tx) => {
      await lock(tx);
      const id = scope(response);
      const entry = await entryFor(tx,request.params.reference,id);
      const { event, finalRound } = await schedule(tx,true,id);
      if (!entry || !event || !["ACTIVE","PAUSED"].includes(event.status ?? "") || !(await active(tx))) contestError(404,"NOT_FOUND");
      const [correction] = await tx.$queryRaw<{ judgeId:string;version:number;marks:Prisma.JsonValue;total:Prisma.Decimal;comments:string;reason:string }[]>`
        SELECT judge_id AS "judgeId",base_version AS version,marks,total,comments,reason FROM public.competition_score_corrections
        WHERE submission_id=${entry.id}::uuid AND approved_at IS NULL FOR UPDATE`;
      if (!correction || correction.version !== request.body?.version || correction.judgeId !== request.body?.judgeId ||
          (await currentWeeklyScore(tx,entry.id,correction.judgeId))?.version !== correction.version) contestError(409,"SCORE_CHANGED");
      await tx.$executeRaw`INSERT INTO public.weekly_score_revisions(submission_id,judge_id,version,marks,total,comments,finalized,reason)
        VALUES(${entry.id}::uuid,${correction.judgeId}::uuid,${correction.version+1},${JSON.stringify(correction.marks)}::jsonb,
        ${correction.total},${correction.comments},true,${correction.reason})`;
      await tx.$executeRaw`UPDATE public.competition_score_corrections SET approved_at=now(),approved_by=${actor.email}
        WHERE submission_id=${entry.id}::uuid AND judge_id=${correction.judgeId}::uuid AND base_version=${correction.version}`;
      const shortlist = await shortlistState(tx,entry.roundId);
      if (shortlist) await tx.$executeRaw`INSERT INTO public.scored_shortlist_versions(round_id,version,state,entries,recorded_by)
        VALUES(${entry.roundId}::uuid,${shortlist.version+1},'REVIEW','[]',${actor.email})`;
      const final = await finalReview(tx,id);
      if (final && (!event.revised || finalRound?.id === entry.roundId)) await tx.$executeRaw`INSERT INTO public.competition_final_reviews(competition_id,version,state,winners,resolution,recorded_by)
        VALUES(${id}::uuid,${final.version+1},'DRAFT','[]','',${actor.email})`;
    });
    return response.json({ ok:true });
  });
  function selectionIssue(saved: Candidate[], recommended: Candidate[], limit: number) {
    if (saved.length > limit) return "SHORTLIST_LIMIT_CHANGED";
    const current = new Map(recommended.map((row) => [row.submissionId,row]));
    if (saved.some(({ submissionId }) => !current.has(submissionId))) return "SHORTLIST_RECOMMENDATIONS_CHANGED";
    if (saved.some(({ submissionId,participantId,sum,criteria }) => {
      const row = current.get(submissionId)!;
      return row.participantId !== participantId || row.sum !== sum ||
        row.criteria.length !== criteria.length || row.criteria.some((value,index) => value !== criteria[index]);
    })) return "SHORTLIST_SCORES_CHANGED";
  }

  if (scored) router.get("/workflow/shortlist/:week", async (request,response) => {
    if (staff(response).role !== "ADMIN") return response.sendStatus(403);
    const data = await db.$transaction(async (tx) => {
      const { event, weeks, finalRound } = await schedule(tx,true,scope(response));
      const week = request.params.week === "final" ? finalRound : weeks.find((item) => String(item.week) === request.params.week);
      if (!week) contestError(404,"NOT_FOUND");
      const publication = await shortlistState(tx,week.id);
      const skipped = publication?.skipped ?? [];
      const { entries, statuses, statusById, original, eligible } = await shortlistCandidates(tx,week,event,scope(response),skipped);
      const {rows} = original;
      const recommended = eligible.recommended.slice(0,week.limit);
      const published = await shortlistState(tx,week.id,true);
      const pending = entries.filter(({ value }) => !value).length;
      const demoActive = await active(tx);
      const finalRanks = new Map(rows.map(({ entryIds, rank }) => [[...entryIds].sort()[0], rank]));
      const eligibleRanks = new Map(eligible.rows.map(({participantId,rank})=>[participantId,rank]));
      const selected = publication?.entries.map(({submissionId})=>submissionId) ?? [];
      const selectedSet = new Set(selected);
      const selectedRows = entries.filter(({submissionId})=>selectedSet.has(submissionId));
      const verified = selectedRows.filter(({participantId})=>statusById.get(participantId)==="VERIFIED").length;
      const filter = request.query.filter;
      const ranked = entries.flatMap(({value,...entry},i) => !value || week.final && !finalRanks.has(entry.submissionId) ? [] : [{
        ...entry, score:value.sum/1000, rank:week.final ? finalRanks.get(entry.submissionId) : i+1,
        eligibleRank:eligibleRanks.get(entry.participantId), skipped:skipped.includes(entry.participantId),
      }]);
      const matching = ranked.filter(row=>filter === "DRAFT" ? selectedSet.has(row.submissionId) :
        ["PENDING","VERIFIED","NOT_FOLLOWING"].includes(String(filter)) ? statusById.get(row.participantId)===filter : true);
      const pages = Math.max(1,Math.ceil(matching.length/40));
      const page = Math.min(pages,Math.max(1,Math.trunc(Number(request.query.page)) || 1));
      const visible = matching.slice((page-1)*40,page*40);
      const profiles = event?.instagramRequired ? await instagramParticipants(tx,scope(response),[...new Set(visible.map(row=>row.participantId))]) : [];
      const visibleIds = new Set([...visible.map(row=>row.submissionId),...selected]);
      return { competitionId:scope(response),limit:week.limit, eligible:eligible.rows.length,pending,completed:entries.length-pending,
        instagramRequired:Boolean(event?.instagramRequired),profiles,verified,page,pages,matching:matching.length,
        counts:Object.fromEntries(["PENDING","VERIFIED","NOT_FOLLOWING"].map(status=>[status,statuses.filter(row=>row.instagramStatus===status).length])),
        entries:visible, selectedRows,
        recommended:recommended.map(({ submissionId }) => submissionId), version:publication?.version ?? 0,
        selectable:(event?.instagramRequired ? eligible.recommended : recommended).filter(row=>visibleIds.has(row.submissionId)).map(({submissionId})=>submissionId),
        selected,
        published: published?.entries.map(({ submissionId }) => submissionId) ?? [],
        state:publication?.state ?? "REVIEW", publishedAt:published?.recordedAt,
        selectionIssue:publication?.state === "PUBLISHED" ? undefined : selectionIssue(publication?.entries ?? [],
          event?.instagramRequired && !publication?.automatic ? eligible.recommended : recommended,week.limit),
        canReopen:Boolean(event?.instagramRequired && demoActive && policy?.publish && publication?.state === "PUBLISHED" &&
          ["ACTIVE","PAUSED"].includes(event.status ?? "")),
        canSelect:demoActive && Boolean(policy?.publish) && publication?.state !== "PUBLISHED" && (!week.final || now() >= +(event?.finalShortlistSelectAt ?? week.publishAfter)),
        canPublish:demoActive && policy?.publish && !pending && now() >= Math.max(+week.closesAt,+week.publishAfter) };
    },{ isolationLevel:"RepeatableRead" });
    return response.json(data);
  });
  router.post("/workflow/shortlist/:week/:action", json({ limit: "512kb", inflate: false }), async (request, response) => {
    const actor = staff(response);
    if (actor.role !== "ADMIN" || !(await active()) || !policy?.publish) return response.sendStatus(403);
    const mutation = await db.$transaction(async (tx) => {
      await lock(tx);
      if (!(await active(tx))) contestError(403, "DEMO_ENDED");
      const { event, weeks, finalRound } = await schedule(tx,scored,scope(response));
      const week = request.params.week === "final" ? finalRound : weeks.find((item) => String(item.week) === request.params.week);
      if (!event || !week || owned && !["ACTIVE","PAUSED"].includes(event.status ?? "")) contestError(404,"NOT_FOUND");
      if (scored) {
        if (!["select","approve","publish","reopen","skip","restore"].includes(request.params.action)) contestError(404,"NOT_FOUND");
        if (week.final && now() < +(event.finalShortlistSelectAt ?? week.publishAfter)) contestError(409, "SHORTLIST_NOT_READY");
        const published = request.params.action === "publish";
        const selecting = request.params.action === "select";
        const current = await shortlistState(tx,week.id);
        const expected = request.body?.version;
        if (request.params.action === "reopen") {
          if (!event.instagramRequired || current?.state !== "PUBLISHED" || expected !== current.version) contestError(409,"RESULT_CHANGED");
          await tx.$executeRaw`INSERT INTO public.scored_shortlist_versions(round_id,version,state,entries,recorded_by)
            VALUES(${week.id}::uuid,${current.version+1},'REVIEW','[]'::jsonb,${actor.email})`;
          return;
        }
        if (current?.state === "PUBLISHED" && published) {
          if (expected === current.version-1) return;
          const [approval] = await tx.$queryRaw<{ selectedVersion: number | null }[]>`
            SELECT approved_version AS "selectedVersion" FROM public.scored_shortlist_versions
            WHERE round_id=${week.id}::uuid AND version=${current.approvedVersion} AND state='APPROVED'`;
          if (Number.isInteger(expected) && expected === approval?.selectedVersion) return;
        }
        const skipped = current?.skipped ?? [];
        if (["skip","restore"].includes(request.params.action)) {
          if (!event.instagramRequired || !current || current.state === "PUBLISHED" || expected !== current.version) contestError(409,"RESULT_CHANGED");
          const participant = request.body?.participantId;
          const removing = request.params.action === "skip";
          if (typeof participant !== "string" || (removing ? !current.entries.some(row=>row.participantId===participant) : !skipped.includes(participant))) {
            contestError(422,"INVALID_SHORTLIST");
          }
          if (removing && !(await instagramParticipants(tx,scope(response),[participant])).some(row=>row.instagramStatus==="PENDING")) {
            contestError(409,"INSTAGRAM_REVIEW_CHANGED");
          }
          const nextSkipped = removing ? [...skipped,participant] : skipped.filter(id=>id!==participant);
          const kept = removing ? current.entries.filter(row=>row.participantId!==participant) : current.entries;
          const {eligible} = await shortlistCandidates(tx,week,event,scope(response),nextSkipped);
          const replacement = removing ? eligible.recommended.find(row=>!kept.some(saved=>saved.participantId===row.participantId)) : undefined;
          const draft = replacement ? [...kept,replacement] : kept;
          await tx.$executeRaw`INSERT INTO public.scored_shortlist_versions(round_id,version,state,entries,recorded_by,automatic,skipped_participants)
            VALUES(${week.id}::uuid,${current.version+1},'REVIEW',${JSON.stringify(draft)}::jsonb,${actor.email},false,${nextSkipped}::text[])`;
          return { replacement:replacement?.submissionId };
        }
        const {entries,eligible,statusById} = await shortlistCandidates(tx,week,event,scope(response),skipped);
        const automatic = selecting ? request.body?.automatic === true : Boolean(current?.automatic);
        const recommended = !event.instagramRequired || automatic ? eligible.recommended.slice(0,week.limit) : eligible.recommended;
        if (!Number.isInteger(expected) || expected !== (current?.version ?? 0) || current?.state === "PUBLISHED") {
          if (!selecting && Number.isInteger(expected) && expected > 0 && current?.state !== "PUBLISHED") {
            const [previous] = await tx.$queryRaw<{ entries: Candidate[] }[]>`
              SELECT entries FROM public.scored_shortlist_versions WHERE round_id=${week.id}::uuid AND version=${expected}`;
            const issue = previous && selectionIssue(previous.entries,recommended,week.limit);
            if (issue) contestError(409,issue);
          }
          contestError(409,"RESULT_CHANGED");
        }
        if (!selecting && (now() < Math.max(+week.publishAfter,+week.closesAt) || entries.some(({ submissionId,value }) => !submissionId || !value))) {
          contestError(409,"SHORTLIST_NOT_READY");
        }
        const saved = current?.entries ?? [];
        if (!selecting) {
          const issue = selectionIssue(saved,recommended,week.limit);
          if (issue) contestError(409,issue);
          if (recommended.length && !saved.length) contestError(409,"SHORTLIST_SELECTION_REQUIRED");
          if (event.instagramRequired && saved.some(({participantId})=>statusById.get(participantId)!=="VERIFIED")) {
            contestError(409,"SHORTLIST_VERIFICATION_REQUIRED");
          }
          if (event.instagramRequired && saved.length < Math.min(week.limit,eligible.recommended.length)) contestError(409,"SHORTLIST_INCOMPLETE");
          if (event.instagramRequired && saved.length < week.limit && request.body?.confirmShortfall !== true) contestError(422,"SHORTLIST_SHORTFALL_CONFIRMATION");
        }
        const ids: unknown = selecting ? request.body?.entryIds : saved.map(({ submissionId }) => submissionId);
        if (!Array.isArray(ids) || new Set(ids).size !== ids.length || ids.length > week.limit ||
            ids.some((id) => !recommended.some(({ submissionId }) => id === submissionId))) contestError(422,"INVALID_SHORTLIST");
        if (event.instagramRequired && automatic && ids.length !== recommended.length) contestError(422,"INVALID_SHORTLIST");
        const picks = recommended.filter(({ submissionId }) => ids.includes(submissionId));
        const snapshot = JSON.stringify(picks);
        let version = (current?.version ?? 0)+1;
        let approvedVersion = published ? current?.version ?? null : null;
        // The explicit confirmation records approval and publication together under the competition lock.
        if (owned && published && current?.state !== "APPROVED") {
          await tx.$executeRaw`INSERT INTO public.scored_shortlist_versions(round_id,version,state,entries,recorded_by,approved_version)
            VALUES(${week.id}::uuid,${version},'APPROVED',${snapshot}::jsonb,${actor.email},${current?.version ?? 0})`;
          approvedVersion = version++;
        }
        await tx.$executeRaw`INSERT INTO public.scored_shortlist_versions(round_id,version,state,entries,recorded_by,approved_version,automatic,skipped_participants)
          VALUES(${week.id}::uuid,${version},${published ? "PUBLISHED" : selecting ? "REVIEW" : "APPROVED"},
          ${snapshot}::jsonb,${actor.email},${approvedVersion},${automatic},${skipped}::text[])`;
        if (published && !scope(response)) await tx.$executeRaw`INSERT INTO public.final_result_versions(version,state,winners,resolution,recorded_by)
          SELECT version+1,'DRAFT','[]','',${actor.email} FROM public.final_result_versions ORDER BY version DESC LIMIT 1`;
        return;
      }
      if (request.params.action !== "publish") contestError(404,"NOT_FOUND");
      if (week.publishedAt) return;
      if (week.pending || week.shortlisted > week.limit || now() < Math.max(+week.publishAfter,+week.closesAt) || now() >= +event.finalClosesAt) contestError(409,"SHORTLIST_NOT_READY");
      const selected = await tx.$queryRaw<{ participantId: string; slot: number }[]>`SELECT p.public_id AS "participantId",s.slot
        FROM public.shortlist_reviews v JOIN public.submissions s ON s.id=v.submission_id JOIN public.participants p ON p.id=v.participant_id
        WHERE v.round_id=${week.id}::uuid AND v.shortlisted AND s.status='SUBMITTED' ORDER BY p.public_id`;
      const entries = selected.map(({ participantId, slot }) => ({ participantId, submissionId: shortSubmissionId(participantId,week.week,slot) }));
      if (entries.some(({ submissionId }) => !submissionId)) contestError(409,"INVALID_SHORTLIST");
      await tx.$executeRaw`INSERT INTO public.shortlist_publications(round_id,entries,published_by)
        VALUES(${week.id}::uuid,${JSON.stringify(entries)}::jsonb,${actor.email})`;
    });
    response.json({ ok: true, ...mutation });
  });
  router.post("/workflow/final", body, async (request, response) => {
    const actor = staff(response);
    if (actor.role !== "ADMIN" || !(await active())) return response.sendStatus(403);
    const { action, version, entryIds, resolution, consentedNames } = request.body ?? {};
    if (!["save","approve","publish"].includes(action) || !Number.isSafeInteger(version) || version < 0) return response.sendStatus(422);
    await db.$transaction(async (tx) => {
      await lock(tx);
      if (!(await active(tx))) contestError(403, "DEMO_ENDED");
      const current = await finalReview(tx,scope(response));
      if (action === "publish" && current?.state === "PUBLISHED" && version === current.version - 1) return;
      if ((current?.version ?? 0) !== version || current?.state === "PUBLISHED") contestError(409,"RESULT_CHANGED");
      const final = await finalRanking(tx,scored,scope(response),true);
      const ranking = "awardRanking" in final ? final.awardRanking ?? [] : final.ranking;
      const slots = prizeSlots(final.event?.winnerCount ?? defaultWinnerCount,ranking.length,scored) ?? 0;
      if (!final.event || owned && !["ACTIVE","PAUSED"].includes(final.event.status ?? "") || !final.complete || final.pending || !slots || ranking.length < slots ||
          now() < +(final.event.revised ? final.event.finalShortlistAt! : scored ? final.event.finalOpensAt : final.event.finalClosesAt)) contestError(409,"RESULT_NOT_READY");
      const note = action === "save" ? resolution : current?.resolution;
      if (typeof note !== "string" || note.length > 1000 || note.includes("\0")) contestError(422,"INVALID_REVIEW");
      if (action === "approve" && current?.state !== "DRAFT" || action === "publish" &&
          (!policy?.publish || current?.state !== "APPROVED" || now() < +final.event.resultsAt || !owned && now() >= +final.event.endsAt)) contestError(409,"RESULT_NOT_READY");
      const winners = checkedSelection(action === "save" ? entryIds : current?.winners.map(({ submissionId }) => submissionId),
        ranking, slots, note, Boolean(final.event.instagramRequired));
      const state = action === "save" ? "DRAFT" : action === "approve" ? "APPROVED" : "PUBLISHED";
      const competitionId = scope(response);
      if (competitionId) {
        if (consentedNames !== undefined && (state !== "PUBLISHED" || !Array.isArray(consentedNames) ||
            new Set(consentedNames).size !== consentedNames.length ||
            consentedNames.some((id) => !winners.some((winner) => winner.participantId === id)))) contestError(422,"INVALID_NAME_CONSENT");
        const recorded = winners.map((winner) => consentedNames?.includes(winner.participantId)
          ? { ...winner,publicNameConsented:true } : winner);
        await tx.$executeRaw`INSERT INTO public.competition_final_reviews(competition_id,version,state,winners,resolution,recorded_by)
          VALUES(${competitionId}::uuid,${version+1},${state},${JSON.stringify(recorded)}::jsonb,${note.trim()},${actor.email})`;
        if (state === "PUBLISHED") {
          await tx.$executeRaw`INSERT INTO public.competition_final_publications(competition_id,version,published_by,competition_name)
            SELECT id,${version+1},${actor.email},name FROM public.competitions WHERE id=${competitionId}::uuid`;
          for (const [index,winner] of winners.entries()) {
            const entry = await entryFor(tx,winner.submissionId,competitionId);
            if (!entry || entry.registrationId !== winner.participantId) contestError(409,"RESULT_CHANGED");
            const position = index+1;
            await tx.$executeRaw`INSERT INTO public.competition_final_awards(competition_id,publication_version,position,participant_id,submission_id,prize_title,prize_details)
              SELECT ${competitionId}::uuid,${version+1},${position},${entry.participantId}::uuid,${entry.id}::uuid,p.title,p.details
              FROM (SELECT 1) stub LEFT JOIN public.competition_prize_settings p
                ON p.competition_id=${competitionId}::uuid AND p.position=${position}`;
          }
        }
        return;
      }
      await tx.$executeRaw`INSERT INTO public.final_result_versions(version,state,winners,resolution,recorded_by)
        VALUES(${version + 1},${state},${JSON.stringify(winners)}::jsonb,${note.trim()},${actor.email})`;
    });
    response.json({ ok: true });
  });
  router.get("/workflow/final/certificate/:place", async (request, response) => {
    if (staff(response).role !== "ADMIN" || !owned && !(await active()) || policy?.certificates !== "winners") return response.sendStatus(403);
    if (!/^(?:[1-9]|1[0-9]|20)$/.test(request.params.place)) return response.sendStatus(404);
    const place = Number(request.params.place);
    const competitionId = scope(response);
    if (certificateOnHold(competitionId)) return response.sendStatus(404);
    const publication = await publishedFinal(db,competitionId);
    const expected = request.query.publication;
    if (expected !== undefined && (!competitionId || typeof expected !== "string" || !/^[1-9]\d{0,9}$/.test(expected))) {
      return response.status(400).json({ code:"INVALID_VERSION" });
    }
    if (expected !== undefined && Number(expected) !== publication?.version) {
      return response.status(409).json({ code:"RESULT_CHANGED" });
    }
    const entry = publication?.winners[place - 1];
    if (!entry) return response.sendStatus(404);
    const person = await db.participant.findUnique({ where: { publicId: entry.participantId }, select: { name: true } });
    if (!person) return response.sendStatus(404);
    const [event] = competitionId ? await db.$queryRaw<{ id: string; name: string }[]>`
      SELECT competition_id AS id,competition_name AS name FROM public.competition_final_publications
      WHERE competition_id=${competitionId}::uuid AND version=${publication?.version}` : [];
    if (competitionId && !event) return response.sendStatus(404);
    const { certificateId, bytes } = await winnerCertificate(person.name, entry.participantId, "FINAL", place, !official,event);
    return response.type("application/pdf").attachment(`${certificateId}.pdf`).send(Buffer.from(bytes));
  });
  router.use(((error, _request, response, next) => {
    if (error instanceof ScheduleInputError) {
      return response.status(422).json({ code:"INVALID_SCHEDULE", fields:{ [error.field]:error.message } });
    }
    if (Number.isInteger(error.status) && error.status >= 400 && error.status < 500) {
      return response.status(error.status).json({ code: error.publicCode ?? error.code ?? "INVALID_REQUEST" });
    }
    next(error);
  }) satisfies import("express").ErrorRequestHandler);
  return router;
}
