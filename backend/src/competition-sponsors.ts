import { randomUUID } from "node:crypto";
import { Router, json } from "express";
import sharp from "sharp";
import { competitionIdPattern } from "./competition-identity.js";
import type { PrismaClient } from "./generated/prisma/client.js";

export function competitionSponsorRoutes(db: PrismaClient) {
  const router = Router({ mergeParams:true });
  router.use((request,response,next) => {
    if (response.locals.staff?.role !== "ADMIN") return response.sendStatus(403);
    if (typeof request.params.competitionId !== "string" || !competitionIdPattern.test(request.params.competitionId)) return response.sendStatus(404);
    response.locals.sponsorCompetitionId = request.params.competitionId;
    next();
  });
  router.get("/",async (_request,response) => {
    const rows = await db.$queryRaw<{ id:string;name:string;website:string | null;position:number;visible:boolean;hasLogo:boolean }[]>`
      SELECT id,name,website,position,visible,logo IS NOT NULL AS "hasLogo" FROM public.competition_sponsors
      WHERE competition_id=${response.locals.sponsorCompetitionId}::uuid ORDER BY position,id`;
    return response.json({ rows });
  });
  router.get("/:sponsorId/logo",async (request,response) => {
    if (!competitionIdPattern.test(request.params.sponsorId)) return response.sendStatus(404);
    const [image] = await db.$queryRaw<{ bytes:Uint8Array }[]>`SELECT logo AS bytes FROM public.competition_sponsors
      WHERE competition_id=${response.locals.sponsorCompetitionId}::uuid AND id=${request.params.sponsorId}::uuid AND logo IS NOT NULL`;
    return image ? response.type("image/webp").send(Buffer.from(image.bytes)) : response.sendStatus(404);
  });
  router.post("/",json({ limit:"360kb",inflate:false }),async (request,response) => {
    const { id,action,name,website,position,visible,logo } = request.body ?? {};
    const competitionId = response.locals.sponsorCompetitionId as string;
    if (!["save","remove"].includes(action) || id !== undefined && (typeof id !== "string" || !competitionIdPattern.test(id))) {
      return response.status(422).json({ code:"INVALID_SPONSOR" });
    }
    let safeWebsite: string | null = null;
    let bytes: Buffer | null = null;
    if (action === "save") {
      if (typeof name !== "string" || !name.trim() || name.length>100 || /[\u0000-\u001f\u007f]/.test(name) ||
          !Number.isSafeInteger(position) || position<1 || position>1000 || typeof visible !== "boolean") {
        return response.status(422).json({ code:"INVALID_SPONSOR" });
      }
      if (website) {
        try {
          if (typeof website !== "string" || website.length>500) throw new Error();
          const parsed = new URL(website);
          if (parsed.protocol !== "https:" || parsed.username || parsed.password) throw new Error();
          safeWebsite = parsed.href;
        } catch { return response.status(422).json({ code:"INVALID_SPONSOR_LINK" }); }
      }
      if (logo !== undefined) {
        try {
          if (typeof logo !== "string" || logo.length>349528 || !/^[A-Za-z0-9+/]+={0,2}$/.test(logo)) throw new Error();
          const input = Buffer.from(logo,"base64");
          if (input.toString("base64") !== logo || input.length>262144) throw new Error();
          const image = sharp(input,{ limitInputPixels:4_000_000,failOn:"error" });
          const meta = await image.metadata();
          if (!["jpeg","png","webp"].includes(meta.format ?? "") || (meta.pages ?? 1)!==1) throw new Error();
          bytes = await image.rotate().resize({ width:480,height:480,fit:"inside",withoutEnlargement:true }).webp({ quality:85 }).toBuffer();
          if (bytes.length>262144) throw new Error();
        } catch { return response.status(422).json({ code:"INVALID_SPONSOR_LOGO" }); }
      }
    }
    const result = await db.$transaction(async (tx) => {
      const [competition] = await tx.$queryRaw<{ status:string }[]>`SELECT status FROM public.competitions
        WHERE id=${competitionId}::uuid FOR UPDATE`;
      if (!competition || !["DRAFT","ACTIVE"].includes(competition.status)) return 409;
      if (action === "remove") {
        if (!id) return 422;
        return await tx.$executeRaw`DELETE FROM public.competition_sponsors WHERE id=${id}::uuid AND competition_id=${competitionId}::uuid` ? 200 : 404;
      }
      const key = id ?? randomUUID();
      const [existing] = await tx.$queryRaw<{ hasLogo:boolean }[]>`SELECT logo IS NOT NULL AS "hasLogo" FROM public.competition_sponsors
        WHERE id=${key}::uuid AND competition_id=${competitionId}::uuid`;
      if (id && !existing) return 404;
      if (visible && !bytes && !existing?.hasLogo) return 422;
      if (id) await tx.$executeRaw`UPDATE public.competition_sponsors SET name=${name.trim()},website=${safeWebsite},position=${position},visible=${visible},
        logo=coalesce(${bytes}::bytea,logo),logo_type=coalesce(${bytes ? "image/webp" : null},logo_type)
        WHERE id=${id}::uuid AND competition_id=${competitionId}::uuid`;
      else {
        const [count] = await tx.$queryRaw<{ total:number }[]>`SELECT count(*)::int AS total FROM public.competition_sponsors WHERE competition_id=${competitionId}::uuid`;
        if (count.total>=40) return 422;
        await tx.$executeRaw`INSERT INTO public.competition_sponsors(id,competition_id,name,website,position,visible,logo,logo_type)
          VALUES(${key}::uuid,${competitionId}::uuid,${name.trim()},${safeWebsite},${position},${visible},${bytes},${bytes ? "image/webp" : null})`;
      }
      return id ? 200 : 201;
    });
    return result < 400 ? response.status(result).json({ ok:true }) : response.status(result).json({ code:"SPONSOR_SAVE_FAILED" });
  });
  return router;
}
