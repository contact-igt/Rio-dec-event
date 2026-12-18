import { randomUUID } from "node:crypto";
import { json, Router } from "express";
import type { StaffIdentity } from "./admin-auth.js";
import { ScheduleInputError, workflowSchedule } from "./client-workflow.js";
import { competitionIdPattern } from "./competition-identity.js";
import type { Prisma, PrismaClient } from "./generated/prisma/client.js";

type Competition = {
  id: string; name: string; status: string; startsAt: Date; endsAt: Date; finalOpensAt: Date;
  revised: boolean; finalEntryPolicy: "DAILY" | "ONCE" | "PENDING"; finalShortlistLimit: number | null; finalShortlistAt: Date | null; finalShortlistSelectAt: Date | null; finalReviewOpensAt: Date | null;
  finalClosesAt: Date; resultsAt: Date; winnerCount: number; revision: number; giftHamper: string | null;
};
type Week = { week: number; opensAt: Date; closesAt: Date; publishAfter: Date; limit: number };
type Prize = { position: number; title: string | null; details: string | null; visible: boolean };

function optionalText(input: unknown, limit: number, field: string) {
  if (input === undefined || input === null) return null;
  if (typeof input !== "string" || input.length > limit || input.includes("\0")) {
    throw new ScheduleInputError(field, `Enter up to ${limit} characters.`);
  }
  return input.trim() || null;
}

function draftInput(body: Record<string, unknown> | null | undefined) {
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (!name || name.length > 120 || /[\u0000-\u001f\u007f]/.test(name)) {
    throw new ScheduleInputError("name", "Enter a competition name of up to 120 characters.");
  }
  if (typeof body?.winnerCount !== "number") throw new ScheduleInputError("winnerCount", "Enter the number of final prizes.");
  const winnerCount = body.winnerCount;
  const schedule = workflowSchedule({
    startsAt: body.startsAt, endsAt: body.endsAt, finalOpensAt: body.finalOpensAt,
    finalClosesAt: body.finalClosesAt, resultsAt: body.resultsAt, winnerCount: body.winnerCount, weeks: body.weeks,
    revised: body.revised, finalEntryPolicy: body.finalEntryPolicy, finalShortlistLimit: body.finalShortlistLimit,
    finalReviewOpensAt: body.finalReviewOpensAt, finalShortlistAt: body.finalShortlistAt, finalShortlistSelectAt: body.finalShortlistSelectAt,
  });
  const giftHamper = optionalText(body.giftHamper, 1000, "giftHamper");
  const configuredPrizes = body.prizes ?? [];
  if (!Array.isArray(configuredPrizes) || configuredPrizes.length > winnerCount) {
    throw new ScheduleInputError("winnerCount", "Configure prizes within the selected prize count.");
  }
  const positions = new Set<number>();
  const prizes: Prize[] = [];
  for (const entry of configuredPrizes) {
    if (!entry || !Number.isInteger(entry.position) || entry.position < 1 || entry.position > winnerCount || positions.has(entry.position)) {
      throw new ScheduleInputError("winnerCount", "Each prize needs a distinct position within the selected prize count.");
    }
    const position: number = entry.position;
    positions.add(position);
    const title = optionalText(entry.title, 120, "prize-title-"+position);
    const details = optionalText(entry.details, 1000, "prize-details-"+position);
    if (typeof entry.visible !== "boolean") throw new ScheduleInputError("prize-visible-"+position, "Choose the prize visibility.");
    if (entry.visible && !title && !details) throw new ScheduleInputError("prize-title-"+position, "Add a title or details before marking this prize visible.");
    if (title || details) prizes.push({ position, title, details, visible: entry.visible });
  }
  return { ...schedule, name, winnerCount, giftHamper, prizes };
}

async function byId(db: Prisma.TransactionClient, id: string) {
  const [draft] = await db.$queryRaw<Competition[]>`
    SELECT id, name, status, starts_at AS "startsAt", ends_at AS "endsAt", final_opens_at AS "finalOpensAt",
      final_closes_at AS "finalClosesAt", results_at AS "resultsAt", winner_count AS "winnerCount", gift_hamper AS "giftHamper", revision, revised_workflow AS revised,
      final_entry_policy AS "finalEntryPolicy", final_shortlist_limit AS "finalShortlistLimit", final_shortlist_at AS "finalShortlistAt", final_shortlist_select_at AS "finalShortlistSelectAt", final_review_opens_at AS "finalReviewOpensAt"
    FROM public.competitions WHERE id=${id}::uuid AND deleted_at IS NULL`;
  if (!draft) return;
  const weeks = await db.$queryRaw<Week[]>`
    SELECT number AS week, opens_at AS "opensAt", closes_at AS "closesAt", publish_after AS "publishAfter", shortlist_limit AS "limit"
    FROM public.competition_round_settings WHERE competition_id=${id}::uuid AND NOT exclusive_final ORDER BY number`;
  const prizes = await db.$queryRaw<Prize[]>`SELECT position,title,details,visible
    FROM public.competition_prize_settings WHERE competition_id=${id}::uuid ORDER BY position`;
  return { ...draft, weeks, prizes };
}

async function completionIssue(db: Prisma.TransactionClient, id: string) {
  const [check] = await db.$queryRaw<{ uploads:boolean; pendingWeeks:number[]; finalPending:boolean }[]>`
    SELECT EXISTS(SELECT FROM public.submissions WHERE competition_id=${id}::uuid AND status='RESERVED') AS uploads,
      ARRAY(SELECT r.number FROM public.rounds r WHERE r.competition_id=${id}::uuid
        AND EXISTS(SELECT FROM public.submissions s WHERE s.round_id=r.id AND s.status='SUBMITTED')
        AND NOT EXISTS(SELECT FROM public.scored_shortlist_versions v WHERE v.round_id=r.id AND v.state='PUBLISHED')
        ORDER BY r.number) AS "pendingWeeks",
      EXISTS(SELECT FROM public.rounds r JOIN LATERAL (
        SELECT entries FROM public.scored_shortlist_versions v WHERE v.round_id=r.id AND v.state='PUBLISHED'
        ORDER BY version DESC LIMIT 1
      ) v ON true WHERE r.competition_id=${id}::uuid AND jsonb_array_length(v.entries)>0)
        AND NOT EXISTS(SELECT FROM public.competition_final_publications WHERE competition_id=${id}::uuid) AS "finalPending"`;
  if (check.uploads) return { code:"COMPETITION_UPLOADS_PENDING" };
  if (check.pendingWeeks.length) return { code:"WEEKLY_PUBLICATIONS_PENDING", weeks:check.pendingWeeks };
  if (check.finalPending) return { code:"FINAL_PUBLICATION_PENDING" };
}

export function competitionDraftRoutes(db: PrismaClient, operations = false, now = Date.now, official = false) {
  const router = Router();
  router.use("/competitions", (_request, response, next) => {
    if ((response.locals.staff as StaffIdentity | undefined)?.role !== "ADMIN") {
      return response.status(403).json({ code: "ADMIN_REQUIRED" });
    }
    next();
  });
  router.get("/competitions", async (_request, response) => {
    const rows = await db.$queryRaw<(Pick<Competition, "id" | "name" | "status" | "startsAt" | "endsAt" | "revision"> & { roundCount:number; canActivate:boolean; pendingFinalPolicy:boolean })[]>`
      SELECT id,name,CASE WHEN status IN ('ACTIVE','PAUSED') AND ends_at<=${new Date(now())} THEN 'ENDED' ELSE status END AS status,
        starts_at AS "startsAt", ends_at AS "endsAt",revision,
        (SELECT count(*)::int FROM public.competition_round_settings r WHERE r.competition_id=c.id AND NOT r.exclusive_final) AS "roundCount",
        (revised_workflow AND final_entry_policy='PENDING') AS "pendingFinalPolicy",
        (status='DRAFT' AND (NOT revised_workflow OR final_entry_policy<>'PENDING') AND ends_at>${new Date(now())} AND EXISTS(
          SELECT FROM public.competition_round_settings r WHERE r.competition_id=c.id AND r.closes_at>${new Date(now())}
        )) AS "canActivate"
      FROM public.competitions c WHERE deleted_at IS NULL
      ORDER BY created_at DESC, id`;
    const legacy = operations && !official ? (await db.$queryRaw<{ id:string;name:string;status:string;startsAt:Date;endsAt:Date;revision:number }[]>`
      SELECT 'legacy' AS id,'Previous Sydney demo' AS name,'ARCHIVED' AS status,starts_at AS "startsAt",ends_at AS "endsAt",0 AS revision
      FROM public.competition_workflow WHERE id AND EXISTS(SELECT FROM public.competitions WHERE status<>'DRAFT')`)[0] : undefined;
    const competitions = await Promise.all(rows.map(async (row) => ({
      ...row, canReactivate:row.status==="DEACTIVATED" && +row.endsAt>now(),
      completion:operations && (row.status==="ENDED" || row.status==="DEACTIVATED" && +row.endsAt<=now())
        ? await completionIssue(db,row.id) : undefined,
    })));
    return response.json({ rows:legacy ? [...competitions,legacy] : competitions,operations });
  });
  router.get("/competitions/:id", async (request, response) => {
    if (!competitionIdPattern.test(request.params.id)) return response.status(404).json({ code: "COMPETITION_NOT_FOUND" });
    const draft = await db.$transaction((tx) => byId(tx, request.params.id), { isolationLevel: "RepeatableRead" });
    return draft ? response.json(draft) : response.status(404).json({ code: "COMPETITION_NOT_FOUND" });
  });
  const body = json({ limit: "128kb", inflate: false });
  if (operations) router.post("/competitions/:id/lifecycle",body,async (request,response) => {
    const id = request.params.id;
    const { action,revision,judgeId,replaceLegacy,confirmName } = request.body ?? {};
    if (!competitionIdPattern.test(id) || !["activate","pause","resume","deactivate","reactivate","complete","archive","delete"].includes(action) ||
        !Number.isSafeInteger(revision) || revision < 1) return response.status(422).json({ code:"INVALID_LIFECYCLE" });
    const outcome = await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('rio-client-workflow',0))::text`;
      const current = await byId(tx,id);
      if (!current) return "COMPETITION_NOT_FOUND";
      if (current.revision !== revision) return "COMPETITION_CHANGED";
      const ended = now() >= +current.endsAt;
      if (action === "delete") {
        if (current.status==="ACTIVE" && !ended) return "ACTIVE_COMPETITION_DELETE";
        if (confirmName !== current.name) return "COMPETITION_NAME_MISMATCH";
        if ((await tx.$queryRaw<{ pending:boolean }[]>`SELECT EXISTS(
          SELECT FROM public.submissions WHERE competition_id=${id}::uuid AND status='RESERVED') AS pending`)[0].pending) {
          return "COMPETITION_UPLOADS_PENDING";
        }
        await tx.$executeRaw`UPDATE public.competitions SET status=CASE WHEN status IN ('ACTIVE','PAUSED') THEN 'ARCHIVED' ELSE status END,
          deleted_at=now(),updated_at=now(),revision=revision+1 WHERE id=${id}::uuid`;
        return { id,status:"DELETED",revision:revision+1 };
      }
      if (action === "deactivate") {
        if (!["ACTIVE","PAUSED"].includes(current.status)) return "COMPETITION_NOT_READY";
        if (confirmName !== current.name) return "COMPETITION_NAME_MISMATCH";
        const [state] = await tx.$queryRaw<{ pending:boolean }[]>`SELECT EXISTS(
          SELECT FROM public.submissions WHERE competition_id=${id}::uuid AND status='RESERVED') AS pending`;
        if (state.pending) return "COMPETITION_UPLOADS_PENDING";
      }
      if (action === "activate" || action === "reactivate") {
        if (current.status !== (action === "activate" ? "DRAFT" : "DEACTIVATED")) return "COMPETITION_NOT_READY";
        if (current.revised && current.finalEntryPolicy === "PENDING") return "FINAL_ENTRY_POLICY_REQUIRED";
        if (ended) return action === "activate" ? "DRAFT_SCHEDULE_EXPIRED" : "COMPETITION_ENDED";
        if (action === "activate" && !current.weeks.some((week) => +week.closesAt>now())) return "DRAFT_SCHEDULE_EXPIRED";
        const [state] = await tx.$queryRaw<{ blocked:boolean;legacyOpen:boolean }[]>`SELECT
          EXISTS(SELECT FROM public.competitions WHERE status IN ('ACTIVE','PAUSED')) OR EXISTS(SELECT FROM public.submissions WHERE status='RESERVED') AS blocked,
          NOT ${official} AND NOT EXISTS(SELECT FROM public.competitions WHERE status<>'DRAFT')
            AND EXISTS(SELECT FROM public.competition_workflow WHERE id AND ends_at>${new Date(now())}) AS "legacyOpen"`;
        if (state.blocked || state.legacyOpen && replaceLegacy !== true) return "ACTIVE_COMPETITION_EXISTS";
        if (action === "activate") {
          if (typeof judgeId !== "string" || !competitionIdPattern.test(judgeId) ||
            !await tx.judge.findFirst({ where:{ id:judgeId,active:true },select:{ id:true } })) return "JUDGE_REQUIRED";
          const rounds = current.revised ? [...current.weeks, {
            week: current.weeks.length + 1, opensAt: current.finalOpensAt, closesAt: current.finalClosesAt,
            limit: current.finalShortlistLimit!, publishAfter: current.finalShortlistAt!, final: true,
          }] : current.weeks;
          for (const week of rounds) {
            if ("final" in week) {
              await tx.$executeRaw`INSERT INTO public.competition_round_settings
                (competition_id,number,opens_at,closes_at,publish_after,shortlist_limit,exclusive_final)
                VALUES(${id}::uuid,${week.week},${week.opensAt},${week.closesAt},${week.publishAfter},${week.limit},true)`;
            }
            const round = randomUUID();
            await tx.$executeRaw`INSERT INTO public.rounds(id,competition_id,number,opens_at,closes_at,updated_at,exclusive_final)
              VALUES(${round}::uuid,${id}::uuid,${week.week},${week.opensAt},${week.closesAt},now(),${"final" in week})`;
            await tx.$executeRaw`INSERT INTO public.competition_workflow_rounds(round_id,shortlist_limit,publish_after)
              VALUES(${round}::uuid,${week.limit},${week.publishAfter})`;
            await tx.judgingWeek.create({ data:{ roundId:round },select:{ roundId:true } });
            await tx.judgingAssignment.create({ data:{ roundId:round,judgeId },select:{ roundId:true } });
          }
        }
      } else if (action === "pause" || action === "resume") {
        if (ended) return "COMPETITION_ENDED";
        if (current.status !== (action==="pause" ? "ACTIVE" : "PAUSED")) return "COMPETITION_NOT_READY";
      } else if (action === "complete") {
        if (!["ACTIVE","PAUSED","DEACTIVATED"].includes(current.status)) return "COMPETITION_NOT_READY";
        if (!ended) return "COMPETITION_STILL_RUNNING";
        const issue = await completionIssue(tx,id);
        if (issue) return issue;
      } else if (action === "archive" && current.status !== "COMPLETED") return "COMPETITION_NOT_READY";
      const status = action === "activate" || action === "resume" || action === "reactivate" ? "ACTIVE"
        : action === "pause" ? "PAUSED" : action === "deactivate" ? "DEACTIVATED" : action === "complete" ? "COMPLETED" : "ARCHIVED";
      await tx.$executeRaw`UPDATE public.competitions SET status=${status},revision=revision+1,updated_at=now() WHERE id=${id}::uuid`;
      return { id,status,revision:revision+1 };
    }, { timeout:15000 });
    if (typeof outcome === "string") return response.status(outcome === "COMPETITION_NOT_FOUND" ? 404 : 409).json({ code:outcome });
    if ("code" in outcome) return response.status(409).json(outcome);
    return response.json(outcome);
  });
  router.post(["/competitions", "/competitions/:id"], body, async (request, response) => {
    const existingId = request.params.id;
    if (existingId !== undefined && (typeof existingId !== "string" || !competitionIdPattern.test(existingId))) {
      return response.status(404).json({ code: "COMPETITION_NOT_FOUND" });
    }
    const revision: unknown = request.body?.revision;
    if (existingId && (typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 1 || revision >= 2147483647)) {
      return response.status(409).json({ code: "COMPETITION_CHANGED" });
    }
    try {
      const draft = draftInput(request.body);
      const id = existingId ?? randomUUID();
      const result = await db.$transaction(async (tx) => {
        if (operations) await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('rio-client-workflow',0))::text`;
        if (existingId) {
          const [existing] = await tx.$queryRaw<Pick<Competition, "status" | "revision">[]>`
            SELECT status, revision FROM public.competitions WHERE id=${id}::uuid AND deleted_at IS NULL FOR UPDATE`;
          if (!existing) return "COMPETITION_NOT_FOUND";
          if (existing.status !== "DRAFT" && !(operations && ["ACTIVE","PAUSED"].includes(existing.status))) return "COMPETITION_READ_ONLY";
          if (existing.revision !== revision) return "COMPETITION_CHANGED";
          if (existing.status !== "DRAFT") {
            const active = await byId(tx,id);
            if (!active || active.weeks.length !== draft.weeks.length) return "ROUNDS_SETUP_REQUIRED";
            if (active.revised !== draft.revised || active.finalEntryPolicy !== draft.finalEntryPolicy) return "SCHEDULE_LOCKED";
            const [state] = await tx.$queryRaw<{ reserved:boolean; approved:boolean }[]>`SELECT
              EXISTS(SELECT FROM public.submissions WHERE competition_id=${id}::uuid AND status='RESERVED') AS reserved,
              EXISTS(SELECT FROM public.competition_final_reviews WHERE competition_id=${id}::uuid AND state IN ('APPROVED','PUBLISHED')) AS approved`;
            if (state?.reserved) return "UPLOAD_IN_PROGRESS";
            if (state?.approved && (+active.finalOpensAt !== +draft.finalOpensAt || +active.finalClosesAt !== +draft.finalClosesAt ||
                +active.resultsAt !== +draft.resultsAt || active.winnerCount !== draft.winnerCount)) return "SCHEDULE_LOCKED";
            if (active.revised && (+active.finalOpensAt !== +draft.finalOpensAt || +active.finalClosesAt !== +draft.finalClosesAt ||
                +active.finalReviewOpensAt! !== +draft.finalReviewOpensAt! || +active.finalShortlistAt! !== +draft.finalShortlistAt! || +active.finalShortlistSelectAt! !== +draft.finalShortlistSelectAt! ||
                active.finalShortlistLimit !== draft.finalShortlistLimit)) {
              const [final] = await tx.$queryRaw<{ id: string; locked: boolean }[]>`SELECT r.id,
                EXISTS(SELECT FROM public.scored_shortlist_versions v WHERE v.round_id=r.id AND v.state='PUBLISHED')
                OR EXISTS(SELECT FROM public.submissions s WHERE s.round_id=r.id AND s.submitted_at IS NOT NULL
                  AND (s.submitted_at<${draft.finalOpensAt} OR s.submitted_at>=${draft.finalClosesAt})) AS locked
                FROM public.rounds r WHERE r.competition_id=${id}::uuid AND r.exclusive_final`;
              if (!final || final.locked) throw new ScheduleInputError("finalOpensAt","This change would invalidate final entries or the published final shortlist.");
              await tx.$executeRaw`UPDATE public.rounds SET opens_at=${draft.finalOpensAt},closes_at=${draft.finalClosesAt},updated_at=now()
                WHERE id=${final.id}::uuid`;
              await tx.$executeRaw`UPDATE public.competition_workflow_rounds SET shortlist_limit=${draft.finalShortlistLimit},publish_after=${draft.finalShortlistAt}
                WHERE round_id=${final.id}::uuid`;
              await tx.$executeRaw`UPDATE public.competition_round_settings SET opens_at=${draft.finalOpensAt},
                closes_at=${draft.finalClosesAt},publish_after=${draft.finalShortlistAt},shortlist_limit=${draft.finalShortlistLimit}
                WHERE competition_id=${id}::uuid AND exclusive_final`;
            }
            for (const [index,week] of draft.weeks.entries()) {
              const previous = active.weeks[index];
              if (+previous.opensAt === +week.opensAt && +previous.closesAt === +week.closesAt &&
                  +previous.publishAfter === +week.publishAfter && previous.limit === week.limit) continue;
              const [round] = await tx.$queryRaw<{ id:string; locked:boolean }[]>`SELECT r.id,
                EXISTS(SELECT FROM public.scored_shortlist_versions v WHERE v.round_id=r.id AND v.state='PUBLISHED')
                OR EXISTS(SELECT FROM public.submissions s WHERE s.round_id=r.id
                   AND s.submitted_at IS NOT NULL AND (s.submitted_at<${week.opensAt} OR s.submitted_at>=${week.closesAt})) AS locked
                FROM public.rounds r WHERE r.competition_id=${id}::uuid AND r.number=${week.week}`;
              if (!round || round.locked) throw new ScheduleInputError("opens-"+week.week,"This change would invalidate existing entries or published results.");
              await tx.$executeRaw`UPDATE public.rounds SET opens_at=${week.opensAt},closes_at=${week.closesAt},updated_at=now()
                WHERE id=${round.id}::uuid`;
              await tx.$executeRaw`UPDATE public.competition_workflow_rounds SET shortlist_limit=${week.limit},publish_after=${week.publishAfter}
                WHERE round_id=${round.id}::uuid`;
            }
          }
          await tx.$executeRaw`UPDATE public.competitions SET name=${draft.name}, starts_at=${draft.startsAt}, ends_at=${draft.endsAt},
            final_opens_at=${draft.finalOpensAt}, final_closes_at=${draft.finalClosesAt}, results_at=${draft.resultsAt},
            winner_count=${draft.winnerCount}, gift_hamper=${draft.giftHamper}, revised_workflow=${draft.revised},
            final_entry_policy=${draft.finalEntryPolicy}, final_shortlist_limit=${draft.finalShortlistLimit},
            final_shortlist_at=${draft.finalShortlistAt}, final_shortlist_select_at=${draft.finalShortlistSelectAt}, final_review_opens_at=${draft.finalReviewOpensAt}, revision=revision+1, updated_at=now()
            WHERE id=${id}::uuid`;
        } else {
          await tx.$executeRaw`INSERT INTO public.competitions (id,name,starts_at,ends_at,final_opens_at,final_closes_at,results_at,winner_count,gift_hamper,
             revised_workflow,final_entry_policy,final_shortlist_limit,final_shortlist_at,final_shortlist_select_at,final_review_opens_at)
            VALUES (${id}::uuid,${draft.name},${draft.startsAt},${draft.endsAt},${draft.finalOpensAt},${draft.finalClosesAt},${draft.resultsAt},${draft.winnerCount},${draft.giftHamper},
             ${draft.revised},${draft.finalEntryPolicy},${draft.finalShortlistLimit},${draft.finalShortlistAt},${draft.finalShortlistSelectAt},${draft.finalReviewOpensAt})`;
        }
        for (const week of draft.weeks) {
          await tx.$executeRaw`INSERT INTO public.competition_round_settings
            (competition_id,number,opens_at,closes_at,publish_after,shortlist_limit)
            VALUES (${id}::uuid,${week.week},${week.opensAt},${week.closesAt},${week.publishAfter},${week.limit})
            ON CONFLICT (competition_id,number) DO UPDATE SET opens_at=excluded.opens_at,closes_at=excluded.closes_at,
              publish_after=excluded.publish_after,shortlist_limit=excluded.shortlist_limit`;
        }
        await tx.$executeRaw`DELETE FROM public.competition_round_settings
          WHERE competition_id=${id}::uuid AND NOT exclusive_final AND number>${draft.weeks.length}`;
        await tx.$executeRaw`DELETE FROM public.competition_prize_settings WHERE competition_id=${id}::uuid`;
        if (draft.prizes.length) {
          await tx.$executeRaw`INSERT INTO public.competition_prize_settings (competition_id,position,title,details,visible)
            SELECT ${id}::uuid, position, title, details, visible FROM jsonb_to_recordset(${JSON.stringify(draft.prizes)}::jsonb)
              AS prize(position integer, title text, details text, visible boolean)`;
        }
        return { id, revision: existingId ? Number(revision)+1 : 1 };
    }, { timeout:15000 });
      if (typeof result === "string") return response.status(result === "COMPETITION_NOT_FOUND" ? 404 : 409).json({ code: result });
      return response.status(existingId ? 200 : 201).json(result);
    } catch (error) {
      if (!(error instanceof ScheduleInputError)) throw error;
      return response.status(422).json({ code: "INVALID_SCHEDULE", fields: { [error.field]: error.message } });
    }
  });
  return router;
}
