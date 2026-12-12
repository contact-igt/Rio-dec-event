import { Router } from "express";
import type { StaffIdentity } from "./admin-auth.js";
import type { AdminImageSigner } from "./admin-images.js";
import { adminReadApi } from "./admin-read.js";
import { competitionIdPattern } from "./competition-identity.js";
import type { PrismaClient } from "./generated/prisma/client.js";
import { judgeReadScope } from "./judging.js";
import { shortlistState, weeklyReviewRows } from "./weekly-scoring.js";

export function competitionHistoryRoutes(db: PrismaClient, judging: PrismaClient, signImage?: AdminImageSigner, reviewPhotos = false,
  workflow?: ReturnType<typeof Router>, recovery?: ReturnType<typeof Router>, official = false) {
  const router = Router({ mergeParams: true });
  router.use(async (request, response, next) => {
    const id = request.params.competitionId;
    const staff = response.locals.staff as StaffIdentity | undefined;
    if (!staff) return response.status(401).json({ code: "AUTH_REQUIRED" });
    if (id === "legacy" && !official && workflow && staff.role === "ADMIN") {
      response.locals.competitionId = null;
      response.locals.competition = { id:"legacy",name:"Previous Sydney demo",status:"ARCHIVED" };
      return next();
    }
    if (typeof id !== "string" || !competitionIdPattern.test(id)) return response.status(404).json({ code: "NOT_FOUND" });
    const [record] = await db.$queryRaw<{ id: string; name: string; status: string }[]>`
      SELECT id,name,status FROM public.competitions WHERE id=${id}::uuid AND status<>'DRAFT' AND deleted_at IS NULL`;
    if (!record || staff.role === "JUDGE" && !await judging.judgingAssignment.findFirst({
      where: { judgeId: staff.id, week: { round: { competitionId: id } } }, select: { roundId: true },
    })) return response.status(404).json({ code: "NOT_FOUND" });
    response.locals.competitionId = id;
    response.locals.competition = record;
    next();
  });
  router.get("/overview", (_request, response) => response.locals.staff.role === "ADMIN"
    ? response.json(response.locals.competition) : response.status(403).json({ code: "FORBIDDEN" }));
  router.get("/awards", async (_request, response) => {
    if (response.locals.staff.role !== "ADMIN") return response.status(403).json({ code: "FORBIDDEN" });
    const id = response.locals.competitionId as string | null;
    if (id === null) {
      const rows = await db.$queryRaw`SELECT v.version,v.recorded_at AS "publishedAt",(item.ordinality)::int AS position,
        item.entry->>'participantId' AS "participantId",item.entry->>'submissionId' AS "submissionId"
        FROM public.final_result_versions v CROSS JOIN LATERAL jsonb_array_elements(v.winners) WITH ORDINALITY AS item(entry,ordinality)
        WHERE v.state='PUBLISHED' ORDER BY v.version DESC,item.ordinality`;
      return response.json({ rows });
    }
    const rows = await db.$queryRaw`
      SELECT v.version, v.published_at AS "publishedAt", a.position, p.public_id AS "participantId", s.public_id AS "submissionId",
        a.prize_title AS "prizeTitle",a.prize_details AS "prizeDetails"
      FROM public.competition_final_publications v
      JOIN public.competition_final_awards a ON (a.competition_id,a.publication_version)=(v.competition_id,v.version)
      JOIN public.participants p ON p.id=a.participant_id
      JOIN public.submissions s ON s.id=a.submission_id
      WHERE v.competition_id=${id}::uuid ORDER BY v.version DESC,a.position`;
    return response.json({ rows });
  });
  router.get("/rankings/:week", async (request,response) => {
    if (response.locals.staff.role !== "ADMIN") return response.status(403).json({ code: "FORBIDDEN" });
    if (!/^(?:[1-9]|[1-4]\d|5[0-2])$/.test(request.params.week)) {
      return response.status(404).json({ code: "NOT_FOUND" });
    }
    const record = await judging.$transaction(async (tx) => {
      const round = await tx.round.findFirst({
        where: { competitionId: response.locals.competitionId as string | null, number: Number(request.params.week) },
        select: { id: true },
      });
      if (!round) return;
      const rows = await weeklyReviewRows(tx, round.id);
      const published = await shortlistState(tx, round.id, true);
      return { rows, published: published ?? null };
    }, { isolationLevel: "RepeatableRead" });
    return record ? response.json(record) : response.status(404).json({ code: "NOT_FOUND" });
  });
  if (recovery) router.use(recovery);
  if (workflow) router.use((request,response,next) => response.locals.competitionId === null ? next() : workflow(request,response,next));
  router.use(judgeReadScope(judging, true, true), adminReadApi(db, signImage, undefined, reviewPhotos, true, true, judging));
  return router;
}
