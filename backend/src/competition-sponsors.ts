import { randomUUID } from "node:crypto";
import { Router, json } from "express";
import sharp from "sharp";
import { competitionIdPattern } from "./competition-identity.js";
import type { PrismaClient } from "./generated/prisma/client.js";
import { sponsorLogoBytes,type SponsorStorage } from "./sponsor-storage.js";

export function competitionSponsorRoutes(db: PrismaClient,storage?:SponsorStorage) {
  const router = Router({ mergeParams:true });
  router.use((request,response,next) => {
    if (response.locals.staff?.role !== "ADMIN") return response.sendStatus(403);
    if (typeof request.params.competitionId !== "string" || !competitionIdPattern.test(request.params.competitionId)) return response.sendStatus(404);
    response.locals.sponsorCompetitionId = request.params.competitionId;
    next();
  });
  router.get("/",async (_request,response) => {
    const rows = await db.$queryRaw<{ id:string;name:string;website:string | null;position:number;visible:boolean;hasLogo:boolean }[]>`
      SELECT id,name,website,position,visible,(logo IS NOT NULL OR logo_object_key IS NOT NULL) AS "hasLogo" FROM public.competition_sponsors
      WHERE competition_id=${response.locals.sponsorCompetitionId}::uuid ORDER BY position,id`;
    return response.json({ rows });
  });
  router.get("/:sponsorId/logo",async (request,response) => {
    if (!competitionIdPattern.test(request.params.sponsorId)) return response.sendStatus(404);
    const [image] = await db.$queryRaw<{ bytes:Uint8Array|null;key:string|null }[]>`SELECT logo AS bytes,logo_object_key AS key FROM public.competition_sponsors
      WHERE competition_id=${response.locals.sponsorCompetitionId}::uuid AND id=${request.params.sponsorId}::uuid`;
    const body = image?.key && storage ? await storage.get(image.key) : image?.bytes && Buffer.from(image.bytes);
    return body ? response.type("image/webp").send(body) : response.sendStatus(404);
  });
  router.post("/",json({ limit:"2900kb",inflate:false }),async (request,response) => {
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
          if (typeof logo !== "string" || logo.length>2796204 || !/^[A-Za-z0-9+/]+={0,2}$/.test(logo)) throw new Error();
          const input = Buffer.from(logo,"base64");
          if (input.toString("base64") !== logo || input.length>2097152) throw new Error();
          const image = sharp(input,{ limitInputPixels:16_000_000,failOn:"error" });
          const meta = await image.metadata();
          if (!["jpeg","png","webp"].includes(meta.format ?? "") || (meta.pages ?? 1)!==1) throw new Error();
          bytes = await image.rotate().resize({ width:480,height:480,fit:"inside",withoutEnlargement:true }).webp({ quality:85 }).toBuffer();
          if (bytes.length>sponsorLogoBytes) throw new Error();
        } catch { return response.status(422).json({ code:"INVALID_SPONSOR_LOGO" }); }
      }
    }
    let uploaded:string | undefined;
    let superseded:string | null | undefined;
    let result:number;
    try {
      result = await db.$transaction(async (tx) => {
      const [competition] = await tx.$queryRaw<{ status:string }[]>`SELECT status FROM public.competitions
        WHERE id=${competitionId}::uuid AND deleted_at IS NULL FOR UPDATE`;
      if (!competition || !["DRAFT","ACTIVE","PAUSED"].includes(competition.status)) return 409;
      if (action === "remove" && !id) return 422;
      const key = id ?? randomUUID();
      const [existing] = await tx.$queryRaw<{ hasLogo:boolean;storageKey:string|null }[]>`SELECT
        (logo IS NOT NULL OR logo_object_key IS NOT NULL) AS "hasLogo",logo_object_key AS "storageKey" FROM public.competition_sponsors
        WHERE id=${key}::uuid AND competition_id=${competitionId}::uuid`;
      if (id && !existing) return 404;
      if (action === "remove") {
        superseded = existing.storageKey;
        await tx.$executeRaw`DELETE FROM public.competition_sponsors WHERE id=${key}::uuid AND competition_id=${competitionId}::uuid`;
        return 200;
      }
      if (visible && !bytes && !existing?.hasLogo) return 422;
      if (!id && (await tx.$queryRaw<{ total:number }[]>`SELECT count(*)::int AS total FROM public.competition_sponsors
        WHERE competition_id=${competitionId}::uuid`)[0].total>=40) return 422;
      if (bytes && storage) {
        uploaded = await storage.put(competitionId,bytes);
        superseded = existing?.storageKey;
      }
      if (id) await tx.$executeRaw`UPDATE public.competition_sponsors SET name=${name.trim()},website=${safeWebsite},position=${position},visible=${visible},
        logo=CASE WHEN ${uploaded ?? null}::text IS NOT NULL THEN NULL ELSE coalesce(${bytes}::bytea,logo) END,
        logo_type=CASE WHEN ${uploaded ?? null}::text IS NOT NULL THEN NULL ELSE coalesce(${bytes ? "image/webp" : null},logo_type) END,
        logo_object_key=coalesce(${uploaded ?? null},logo_object_key)
        WHERE id=${id}::uuid AND competition_id=${competitionId}::uuid`;
      else {
        await tx.$executeRaw`INSERT INTO public.competition_sponsors(id,competition_id,name,website,position,visible,logo,logo_type,logo_object_key)
          VALUES(${key}::uuid,${competitionId}::uuid,${name.trim()},${safeWebsite},${position},${visible},
          ${uploaded ? null : bytes},${bytes && !uploaded ? "image/webp" : null},${uploaded ?? null})`;
      }
      return id ? 200 : 201;
      },{ timeout:9000 });
    } catch {
      // An ambiguous transaction outcome may still reference the uploaded object.
      return response.status(503).json({ code:"SPONSOR_STORAGE_UNAVAILABLE" });
    }
    if (superseded && storage) await storage.remove(superseded).catch(() => {});
    return result < 400 ? response.status(result).json({ ok:true }) : response.status(result).json({ code:"SPONSOR_SAVE_FAILED" });
  });
  return router;
}
