import { Router } from "express";
import type { StaffIdentity } from "./admin-auth.js";
import type { AdminImageSigner } from "./admin-images.js";
import { adminReadApi } from "./admin-read.js";
import { competitionIdPattern } from "./competition-identity.js";
import { Prisma, type PrismaClient } from "./generated/prisma/client.js";
import { judgeReadScope, revisedScale, scale } from "./judging.js";
import { shortSubmissionId } from "./submission-reference.js";
import { shortlistState, weeklyReviewRows, type Candidate } from "./weekly-scoring.js";

export function competitionHistoryRoutes(db: PrismaClient, judging: PrismaClient, signImage?: AdminImageSigner, reviewPhotos = false,
  workflow?: ReturnType<typeof Router>, recovery?: ReturnType<typeof Router>, official = false) {
  const router = Router({ mergeParams: true });
  router.use(async (request, response, next) => {
    const id = request.params.competitionId;
    const staff = response.locals.staff as StaffIdentity | undefined;
    if (!staff) return response.status(401).json({ code: "AUTH_REQUIRED" });
    if (request.method !== "GET" && !request.path.startsWith("/recovery/")) return response.sendStatus(405);
    if (id === "legacy" && !official && workflow && staff.role === "ADMIN") {
      response.locals.competitionId = null;
      response.locals.competition = { id:"legacy",name:"Previous Sydney demo",status:"ARCHIVED" };
      return next();
    }
    if (typeof id !== "string" || !competitionIdPattern.test(id)) return response.status(404).json({ code: "NOT_FOUND" });
    const [record] = await db.$queryRaw<{ id: string; name: string; status: string; revised: boolean }[]>`
      SELECT id,name,status,revised_workflow AS revised FROM public.competitions WHERE id=${id}::uuid AND status<>'DRAFT' AND deleted_at IS NULL`;
    if (!record || staff.role === "JUDGE" && !await judging.judgingAssignment.findFirst({
      where: { judgeId: staff.id, week: { round: { competitionId: id } } }, select: { roundId: true },
    })) return response.status(404).json({ code: "NOT_FOUND" });
    response.locals.competitionId = id;
    response.locals.competition = record;
    next();
  });
  router.get("/overview", (_request, response) => response.locals.staff.role === "ADMIN"
    ? response.json(response.locals.competition) : response.status(403).json({ code: "FORBIDDEN" }));
  router.get("/awards", async (request, response) => {
    if (response.locals.staff.role !== "ADMIN") return response.status(403).json({ code: "FORBIDDEN" });
    const id = response.locals.competitionId as string | null;
    if (id === null) {
      const rows = await db.$queryRaw`SELECT v.version,v.recorded_at AS "publishedAt",(item.ordinality)::int AS position,
        item.entry->>'participantId' AS "participantId",item.entry->>'submissionId' AS "submissionId"
        FROM public.final_result_versions v CROSS JOIN LATERAL jsonb_array_elements(v.winners) WITH ORDINALITY AS item(entry,ordinality)
        WHERE v.state='PUBLISHED' ORDER BY v.version DESC,item.ordinality`;
      return response.json({ rows });
    }
    const includeContact = request.query.contact === "1";
    const rows = await db.$queryRaw<{ version:number; position:number; participantId:string; name:string; submissionId:string;
      whatsapp?:string; locality?:string;
      week:number; slot:number; prizeTitle:string|null; prizeDetails:string|null; snapshot:Candidate[]|null }[]>`
      SELECT v.version,a.position,p.public_id AS "participantId",p.name,s.public_id AS "submissionId",r.number AS week,s.slot,
        ${includeContact ? Prisma.sql`p.whatsapp,p.locality,` : Prisma.empty}
        a.prize_title AS "prizeTitle",a.prize_details AS "prizeDetails",published.entries AS snapshot
      FROM public.competition_final_publications v
      JOIN public.competition_final_awards a ON (a.competition_id,a.publication_version)=(v.competition_id,v.version)
      JOIN public.participants p ON p.id=a.participant_id
      JOIN public.submissions s ON s.id=a.submission_id
      JOIN public.rounds r ON r.id=s.round_id
      LEFT JOIN LATERAL (
        SELECT entries FROM public.scored_shortlist_versions
        WHERE round_id=r.id AND state='PUBLISHED' AND recorded_at<=v.published_at
        ORDER BY version DESC LIMIT 1
      ) published ON true
      WHERE v.competition_id=${id}::uuid AND v.version=(
        SELECT max(version) FROM public.competition_final_publications WHERE competition_id=v.competition_id
      ) ORDER BY a.position`;
    return response.json({ rows:rows.map(({ snapshot,slot,...row }) => {
      const submissionId = shortSubmissionId(row.participantId,row.week,slot) ?? row.submissionId;
      const published = snapshot?.find((item) => item.submissionId===submissionId && item.participantId===row.participantId);
      return { ...row,submissionId,score:published ? published.sum/1000 : null };
    }) });
  });
  router.get("/rankings/:week", async (request,response) => {
    if (response.locals.staff.role !== "ADMIN") return response.status(403).json({ code: "FORBIDDEN" });
    if (!/^(?:[1-9]|[1-4]\d|5[0-3])$/.test(request.params.week)) {
      return response.status(404).json({ code: "NOT_FOUND" });
    }
    const { view = "rankings", page = "1", limit = "12", q = "" } = request.query;
    if (!["rankings","shortlists"].includes(String(view)) || typeof view !== "string" ||
        typeof page !== "string" || !/^[1-9]\d{0,3}$/.test(page) ||
        typeof limit !== "string" || !/^(?:[1-9]|[12]\d|30)$/.test(limit) ||
        typeof q !== "string" || q.length>100) return response.sendStatus(400);
    const record = await judging.$transaction(async (tx) => {
      const round = await tx.round.findFirst({
        where: { competitionId: response.locals.competitionId as string | null, number: Number(request.params.week) },
        select: { id: true },
      });
      if (!round) return;
      const published = await shortlistState(tx, round.id, true);
      const filters = q.trim().toLowerCase();
      const shortlist = view==="shortlists" ? published?.entries ?? [] : undefined;
      const people = shortlist?.length ? await tx.participant.findMany({
        where:{ publicId:{ in:shortlist.map(({ participantId }) => participantId) },competitionId:response.locals.competitionId as string|null },
        select:{ publicId:true,name:true },
      }) : [];
      const names = new Map(people.map(({ publicId,name }) => [publicId,name]));
      const source = shortlist
        ? shortlist.map((item) => ({ ...item,name:names.get(item.participantId) ?? "",score:item.sum/1000 }))
        : (await weeklyReviewRows(tx,round.id,response.locals.competition?.revised ? revisedScale : scale)).flatMap((entry,index) =>
          entry.value ? [{ ...entry,rank:index+1,score:entry.value.sum/1000 }] : []);
      const matches = source.filter((row) => [row.name,row.participantId,row.submissionId].some((value) => value.toLowerCase().includes(filters)));
      return { rows:matches.slice((Number(page)-1)*Number(limit),Number(page)*Number(limit)), total:matches.length,
        page:Number(page),limit:Number(limit),published:view==="shortlists" && published ? { recordedAt:published.recordedAt } : published ?? null };
    }, { isolationLevel: "RepeatableRead" });
    return record ? response.json(record) : response.status(404).json({ code: "NOT_FOUND" });
  });
  if (recovery) router.use(recovery);
  if (workflow) router.use((request,response,next) => response.locals.competitionId === null || request.method !== "GET" ? next() : workflow(request,response,next));
  router.use(judgeReadScope(judging, true, true, db), adminReadApi(db, signImage, undefined, reviewPhotos, true, true, judging));
  return router;
}
