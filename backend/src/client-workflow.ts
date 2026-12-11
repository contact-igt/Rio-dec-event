import { Router, json } from "express";
import type { StaffIdentity } from "./admin-auth.js";
import { checkedSelection, criterionUnits, prizeSlots, rankFinalized } from "./event-results.js";
import type { Prisma, PrismaClient } from "./generated/prisma/client.js";
import { rubric, scoreInput } from "./judging.js";
import { shortSubmissionId, submissionLookup } from "./submission-reference.js";
import { winnerCertificate } from "./winner-certificate.js";
import { currentWeeklyScore, recommendShortlist, shortlistState, weeklyReviewRows } from "./weekly-scoring.js";
import { demoAccessDeadline } from "./demo-schedule.js";

type Db = Prisma.TransactionClient;
type Entry = { id: string; roundId: string; participantId: string; registrationId: string; week: number; slot: number };
type PublishedEntry = { participantId: string; submissionId: string };
type Result = { version: number; state: string; winners: PublishedEntry[]; resolution: string };
type Schedule = { startsAt: Date; endsAt: Date; finalOpensAt: Date; finalClosesAt: Date; resultsAt: Date; prizes: unknown; sponsors: unknown;
  accessUntil: Date | null; winnerCount: number | null };
type Week = { id: string; week: number; opensAt: Date; closesAt: Date; roundStatus: string; publishAfter: Date; limit: number; total: number; pending: number;
  shortlisted: number; publishedAt: Date | null; entries: PublishedEntry[] | null };
type Score = { version: number; marks: Prisma.JsonValue; total: Prisma.Decimal; finalized: boolean; comments: string; reason: string | null; recordedAt: Date };

async function schedule(db: Db, scored = false) {
  const [event] = await db.$queryRaw<Schedule[]>`SELECT starts_at AS "startsAt",ends_at AS "endsAt",final_opens_at AS "finalOpensAt",
    final_closes_at AS "finalClosesAt",results_at AS "resultsAt",prizes,sponsors,
    demo_access_until AS "accessUntil",winner_count AS "winnerCount" FROM public.competition_workflow WHERE id`;
  const weeks = await db.$queryRaw<Week[]>`SELECT r.id,r.number AS week,r.opens_at AS "opensAt",r.closes_at AS "closesAt",r.status AS "roundStatus",
    c.publish_after AS "publishAfter",c.shortlist_limit AS "limit",p.published_at AS "publishedAt",p.entries,
    count(s.id)::int AS total,count(s.id) FILTER (WHERE v.submission_id IS NULL)::int AS pending,
    count(s.id) FILTER (WHERE v.shortlisted)::int AS shortlisted
    FROM public.competition_workflow_rounds c JOIN public.rounds r ON r.id=c.round_id
    LEFT JOIN public.shortlist_publications p ON p.round_id=r.id
    LEFT JOIN public.submissions s ON s.round_id=r.id AND s.status='SUBMITTED'
    LEFT JOIN public.shortlist_reviews v ON v.submission_id=s.id
    GROUP BY r.id,c.round_id,p.round_id ORDER BY r.number`;
  if (scored) await Promise.all(weeks.map(async (week) => {
    const publication = await shortlistState(db, week.id, true);
    week.publishedAt = publication?.recordedAt ?? null;
    week.entries = publication?.entries.map(({ participantId, submissionId }) => ({ participantId, submissionId })) ?? null;
  }));
  return { event, weeks };
}

async function publishedFinal(db: Db) {
  return (await db.$queryRaw<Result[]>`SELECT version,state,winners,resolution FROM public.final_result_versions
    WHERE state='PUBLISHED' ORDER BY version DESC LIMIT 1`)[0];
}

export async function publicClientResults(db: Db, scored = false) {
  const { event, weeks } = await schedule(db, scored);
  const final = await publishedFinal(db);
  return { demo: true, active: Boolean(event), prizes: event?.prizes ?? [], sponsors: event?.sponsors ?? [],
    weeks: weeks.map(({ week, publishedAt, entries }) => ({ week, publishedAt, entries: entries ?? [] })),
    winners: final?.winners ?? [] };
}

async function entryFor(db: Db, reference: string) {
  const lookup = submissionLookup(reference);
  if (!lookup) return;
  const record = await db.submission.findFirst({ where: { ...lookup, status: "SUBMITTED" },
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

async function pool(db: Db, scored = false) {
  const { event, weeks } = await schedule(db, scored);
  const complete = Boolean(weeks.length && weeks.every((week) => week.publishedAt));
  return { event, weeks, complete, entries: complete ? weeks.flatMap((week) => week.entries ?? []) : [] };
}

async function finalRanking(db: Db, scored = false) {
  const state = await pool(db, scored);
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

class ScheduleInputError extends Error {
  constructor(readonly field: string, message: string) { super(message); }
}

export function workflowSchedule(input: unknown, existingDeadline?: number) {
  const invalid = (field: string, message: string): never => { throw new ScheduleInputError(field, message); };
  if (!input || typeof input !== "object") return invalid("schedule", "Enter the competition schedule.");
  const value = input as Record<string, unknown>;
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
  if (resultsAt >= endsAt) invalid("resultsAt","Final announcement must open before the competition ends.");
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
  return { startsAt, endsAt, finalOpensAt, finalClosesAt, resultsAt, accessUntil, winnerCount: winnerCount as number | undefined, weeks, prizes,
    sponsors: sponsors.map(({ name, logo, link }) => ({ name, logo, ...(link ? { link } : {}) })) };
}

export function clientWorkflowRoutes(db: PrismaClient, now: () => number, deadline?: number,
  policy?: { publish: boolean; certificates: string; count?: number | null }, scored = false) {
  const router = Router();
  const body = json({ limit: "8kb", inflate: false });
  const staff = (response: import("express").Response) => response.locals.staff as StaffIdentity;
  const active = async (connection: Db = db) => deadline === undefined || now() < await demoAccessDeadline(connection, deadline);
  const defaultWinnerCount = policy?.count === null ? 0 : policy?.count ?? 3;
  router.post("/workflow/schedule", body, async (request, response) => {
    if (staff(response).role !== "ADMIN") return response.sendStatus(403);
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
    const data = await db.$transaction((tx) => finalRanking(tx,scored), { isolationLevel: "RepeatableRead" });
    const actor = staff(response);
    const effectiveDeadline = data.event?.accessUntil?.getTime() ?? deadline;
    const isActive = effectiveDeadline === undefined || now() < effectiveDeadline;
    const assigned = actor.role === "JUDGE" ? await db.judgingAssignment.findMany({ where: { judgeId: actor.id }, select: { roundId: true } }) : undefined;
    const weeks = assigned ? data.weeks.filter((week) => assigned.some(({ roundId }) => roundId === week.id)) : data.weeks;
    const publication = actor.role === "ADMIN" ? (await db.$queryRaw<Result[]>`SELECT version,state,winners,resolution FROM public.final_result_versions ORDER BY version DESC LIMIT 1`)[0] : undefined;
    const finalPool = actor.role === "JUDGE" ? weeks.flatMap((week) => data.complete ? week.entries ?? [] : []) : data.entries;
    const finalized = new Set(data.finalized);
    const progress = scored ? await Promise.all(weeks.map(async (week) => {
      const rows = await weeklyReviewRows(db,week.id);
      const eligible = new Set(rows.filter((row) => row.value).map(({ participantId }) => participantId)).size;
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
      where: { publicId: { in: data.ranking.map(({ participantId }) => participantId) } }, select: { name: true, publicId: true },
    }) : [];
    response.json({ event: data.event, weeks: progress, scored, finalPool,
      pendingFinal: finalPool.filter(({ submissionId }) => !finalized.has(submissionId)).length,
      winnerCount:data.event?.winnerCount ?? defaultWinnerCount, deadline: effectiveDeadline === undefined ? null : new Date(effectiveDeadline),
      canEditSchedule: actor.role === "ADMIN",
      entryWeeks: scored && actor.role === "ADMIN" ? Object.fromEntries(weeks.flatMap((week) =>
        (week.entries ?? []).map(({ submissionId }) => [submissionId,week.week]))) : undefined,
      ranking: actor.role === "ADMIN" ? data.ranking.map(({ sum: _sum, criteria: _criteria, ...row }) => ({
        ...row, name: names.find(({ publicId }) => publicId === row.participantId)?.name,
      })) : [], publication,
      canAssign: isActive && data.complete && Boolean(data.event && now() >= +(scored ? data.event.finalOpensAt : data.event.finalClosesAt)),
      canPublishFinal: isActive && Boolean(policy?.publish && data.event && now() >= +data.event.resultsAt && now() < +data.event.endsAt),
      published: actor.role === "ADMIN" ? (await publishedFinal(db))?.winners ?? [] : undefined });
  });
  router.get("/workflow/entry/:reference", async (request, response) => {
    const actor = staff(response);
    const entry = await entryFor(db, request.params.reference);
    if (!entry || actor.role === "JUDGE" && !await db.judgingAssignment.findUnique({
      where: { roundId_judgeId: { roundId: entry.roundId, judgeId: actor.id } }, select: { roundId: true },
    })) return response.sendStatus(404);
    const { event, weeks, complete, entries } = await pool(db,scored);
    const week = weeks.find(({ id }) => id === entry.roundId);
    if (scored) {
      const assigned = await db.judgingAssignment.findMany({ where: { roundId: entry.roundId }, select: { judgeId: true, judge: { select: { active:true } } } });
      const judge = assigned.find(({ judge }) => judge.active)?.judgeId;
      const score = judge ? await currentWeeklyScore(db,entry.id,judge) : undefined;
      const history = await db.$queryRaw<{ version: number; total: Prisma.Decimal; reason: string | null; recordedAt: Date }[]>`
        SELECT version,total,reason,recorded_at AS "recordedAt" FROM public.weekly_score_revisions
        WHERE submission_id=${entry.id}::uuid AND finalized AND (${actor.role === "ADMIN"} OR judge_id::text=${actor.role === "JUDGE" ? actor.id : ""})
        ORDER BY recorded_at DESC,version DESC LIMIT 30`;
      return response.json({ rubric, status: score?.finalized ? "Scored" : score ? "Draft Score" : "Pending Review",
        canScore: actor.role === "JUDGE" && await active() && Boolean(week && event && now() >= +event.startsAt && now() < +event.endsAt),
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
      const entry = await entryFor(tx, request.params.reference);
      if (!entry) contestError(404, "NOT_FOUND");
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`rio-judging-week:${entry.roundId}`},0))::text`;
      if (!await tx.judgingAssignment.findUnique({ where: { roundId_judgeId: { roundId: entry.roundId, judgeId: actor.id } }, select: { roundId: true } })) {
        contestError(404,"NOT_FOUND");
      }
      const judge = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM public.judges WHERE id=${actor.id}::uuid AND active AND session_version=${actor.version} FOR UPDATE`;
      if (!judge.length) contestError(401, "AUTH_REQUIRED");
      const { event, weeks, complete, entries } = await pool(tx,scored);
      const week = weeks.find(({ id }) => id === entry.roundId);
      if (!event || !week) contestError(409, "WORKFLOW_NOT_CONFIGURED");
      const action = request.body?.action;
      if (scored) {
        if (action !== "score" || now() < +event.startsAt || now() >= +event.endsAt) contestError(409,"WEEKLY_JUDGING_CLOSED");
        const input = scoreInput(request.body);
        if (!input) contestError(422,"INVALID_SCORE");
        const current = await currentWeeklyScore(tx,entry.id,actor.id);
        if ((current?.version ?? 0) !== input.version) contestError(409,"SCORE_CHANGED");
        const reason = typeof request.body.reason === "string" ? request.body.reason.trim() : "";
        if (reason.length > 1000 || reason.includes("\0") || current?.finalized && (!input.finalize || reason.length < 10)) {
          contestError(422,"REVISION_REASON_REQUIRED");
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
  if (scored) router.get("/workflow/shortlist/:week", async (request,response) => {
    if (staff(response).role !== "ADMIN") return response.sendStatus(403);
    const data = await db.$transaction(async (tx) => {
      const { weeks } = await schedule(tx, true);
      const week = weeks.find((item) => String(item.week) === request.params.week);
      if (!week) contestError(404,"NOT_FOUND");
      const entries = await weeklyReviewRows(tx,week.id);
      const { rows, recommended } = recommendShortlist(entries.flatMap(({ value, submissionId, participantId }) =>
        value && submissionId ? [{ ...value,submissionId,participantId }] : []),week.limit);
      const publication = await shortlistState(tx,week.id);
      const published = await shortlistState(tx,week.id,true);
      const pending = entries.filter(({ value }) => !value).length;
      const demoActive = await active(tx);
      return { limit:week.limit, eligible:rows.length,pending,completed:entries.length-pending,
        entries:entries.map(({ value,...entry },i) => ({ ...entry, score:value ? value.sum/1000 : null, rank:value ? i+1 : null })),
        recommended:recommended.map(({ submissionId }) => submissionId), version:publication?.version ?? 0,
        selected: publication?.entries.map(({ submissionId }) => submissionId) ?? [],
        published: published?.entries.map(({ submissionId }) => submissionId) ?? [],
        state:publication?.state ?? "REVIEW", publishedAt:published?.recordedAt,
        canSelect:demoActive && Boolean(policy?.publish) && publication?.state !== "PUBLISHED",
        canPublish:demoActive && policy?.publish && !pending && now() >= Math.max(+week.closesAt,+week.publishAfter) };
    },{ isolationLevel:"RepeatableRead" });
    return response.json(data);
  });
  router.post("/workflow/shortlist/:week/:action", json({ limit: "512kb", inflate: false }), async (request, response) => {
    const actor = staff(response);
    if (actor.role !== "ADMIN" || !(await active()) || !policy?.publish) return response.sendStatus(403);
    await db.$transaction(async (tx) => {
      await lock(tx);
      if (!(await active(tx))) contestError(403, "DEMO_ENDED");
      const { event, weeks } = await schedule(tx,scored);
      const week = weeks.find((item) => String(item.week) === request.params.week);
      if (!event || !week) contestError(404,"NOT_FOUND");
      if (scored) {
        if (!["select","approve","publish"].includes(request.params.action)) contestError(404,"NOT_FOUND");
        const published = request.params.action === "publish";
        const selecting = request.params.action === "select";
        const current = await shortlistState(tx,week.id);
        if (current?.state === "PUBLISHED" && published && request.body?.version === current.version-1) return;
        if (!Number.isInteger(request.body?.version) || request.body.version !== (current?.version ?? 0)) contestError(409,"RESULT_CHANGED");
        if (current?.state === "PUBLISHED") contestError(409,"RESULT_CHANGED");
        const entries = await weeklyReviewRows(tx,week.id);
        if (!selecting && (now() < Math.max(+week.publishAfter,+week.closesAt) || entries.some(({ submissionId,value }) => !submissionId || !value))) {
          contestError(409,"SHORTLIST_NOT_READY");
        }
        const { recommended } = recommendShortlist(entries.flatMap(({ value,submissionId,participantId }) =>
          value && submissionId ? [{...value,submissionId,participantId}] : []),week.limit);
        const ids: unknown = selecting ? request.body?.entryIds : current?.entries.map(({ submissionId }) => submissionId) ?? [];
        if (!Array.isArray(ids) || new Set(ids).size !== ids.length || ids.length > week.limit ||
            ids.some((id) => !recommended.some(({ submissionId }) => id === submissionId))) contestError(422,"INVALID_SHORTLIST");
        const picks = recommended.filter(({ submissionId }) => ids.includes(submissionId));
        const fingerprint = (rows: typeof recommended) => JSON.stringify(rows.map(({ participantId,submissionId,sum,criteria }) =>
          [participantId,submissionId,sum,criteria]));
        if (!selecting && recommended.length && (!picks.length || fingerprint(current?.entries ?? []) !== fingerprint(picks))) {
          contestError(409,"SHORTLIST_APPROVAL_REQUIRED");
        }
        const version = (current?.version ?? 0)+1;
        await tx.$executeRaw`INSERT INTO public.scored_shortlist_versions(round_id,version,state,entries,recorded_by,approved_version)
          VALUES(${week.id}::uuid,${version},${published ? "PUBLISHED" : selecting ? "REVIEW" : "APPROVED"},
          ${JSON.stringify(picks)}::jsonb,${actor.email},${published ? current?.version ?? null : null})`;
        if (published) await tx.$executeRaw`INSERT INTO public.final_result_versions(version,state,winners,resolution,recorded_by)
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
    response.json({ ok: true });
  });
  router.post("/workflow/final", body, async (request, response) => {
    const actor = staff(response);
    if (actor.role !== "ADMIN" || !(await active())) return response.sendStatus(403);
    const { action, version, entryIds, resolution } = request.body ?? {};
    if (!["save","approve","publish"].includes(action) || !Number.isSafeInteger(version) || version < 0) return response.sendStatus(422);
    await db.$transaction(async (tx) => {
      await lock(tx);
      if (!(await active(tx))) contestError(403, "DEMO_ENDED");
      const [current] = await tx.$queryRaw<Result[]>`SELECT version,state,winners,resolution FROM public.final_result_versions ORDER BY version DESC LIMIT 1`;
      if (action === "publish" && current?.state === "PUBLISHED" && version === current.version - 1) return;
      if ((current?.version ?? 0) !== version || current?.state === "PUBLISHED") contestError(409,"RESULT_CHANGED");
      const final = await finalRanking(tx,scored);
      const slots = prizeSlots(final.event?.winnerCount ?? defaultWinnerCount,final.ranking.length,scored) ?? 0;
      if (!final.event || !final.complete || final.pending || !slots || final.ranking.length < slots ||
          now() < +(scored ? final.event.finalOpensAt : final.event.finalClosesAt)) contestError(409,"RESULT_NOT_READY");
      const note = action === "save" ? resolution : current?.resolution;
      if (typeof note !== "string" || note.length > 1000 || note.includes("\0")) contestError(422,"INVALID_REVIEW");
      if (action === "approve" && current?.state !== "DRAFT" || action === "publish" &&
          (!policy?.publish || current?.state !== "APPROVED" || now() < +final.event.resultsAt || now() >= +final.event.endsAt)) contestError(409,"RESULT_NOT_READY");
      const winners = checkedSelection(action === "save" ? entryIds : current?.winners.map(({ submissionId }) => submissionId), final.ranking, slots, note);
      const state = action === "save" ? "DRAFT" : action === "approve" ? "APPROVED" : "PUBLISHED";
      await tx.$executeRaw`INSERT INTO public.final_result_versions(version,state,winners,resolution,recorded_by)
        VALUES(${version + 1},${state},${JSON.stringify(winners)}::jsonb,${note.trim()},${actor.email})`;
    });
    response.json({ ok: true });
  });
  router.get("/workflow/final/certificate/:place", async (request, response) => {
    if (staff(response).role !== "ADMIN" || !(await active()) || policy?.certificates !== "winners") return response.sendStatus(403);
    if (!/^(?:[1-9]|1[0-9]|20)$/.test(request.params.place)) return response.sendStatus(404);
    const place = Number(request.params.place);
    const entry = (await publishedFinal(db))?.winners[place - 1];
    if (!entry) return response.sendStatus(404);
    const person = await db.participant.findUnique({ where: { publicId: entry.participantId }, select: { name: true } });
    if (!person) return response.sendStatus(404);
    const { certificateId, bytes } = await winnerCertificate(person.name, entry.participantId, "FINAL", place, true);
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
