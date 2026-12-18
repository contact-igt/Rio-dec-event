import { createHmac, randomInt } from "node:crypto";
import { readRdsFile } from "./backend-config.js";
import { Prisma } from "./generated/prisma/client.js";

export const shortReturningCode = /^[0-9]{8}$/;

export function shortReturningKey(environment: NodeJS.ProcessEnv) {
  if (!environment.RIO_SHORT_RETURNING_CODE_KEY_FILE) return undefined;
  const value = readRdsFile(environment.RIO_SHORT_RETURNING_CODE_KEY_FILE).trim();
  if (!/^[a-f0-9]{64}$/.test(value)) throw new Error("Invalid short returning-code key");
  return Buffer.from(value, "hex");
}

export function shortCodeHash(key: Buffer, code: string) {
  return createHmac("sha256", key).update("RIO short returning code v1:").update(code).digest();
}

export async function issueShortCode(db: Prisma.TransactionClient, key: Buffer, participantId: string, replace = false) {
  // Serialize issuance across registration and recovery, with the unique index as a second guard.
  await db.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('rio-short-returning-code',0))::text`;
  for (let attempt = 0; attempt < 32; attempt++) {
    const code = String(randomInt(100_000_000)).padStart(8, "0");
    const digest = shortCodeHash(key, code);
    const [collision] = await db.$queryRaw<{ present: boolean }[]>`SELECT EXISTS(
      SELECT FROM public.returning_code_replacements WHERE code_hash=${digest}) AS present`;
    if (collision.present) continue;
    await db.$executeRaw`INSERT INTO public.returning_code_replacements (participant_id,code_hash)
      VALUES (${participantId}::uuid,${digest}) ${replace ? Prisma.sql`ON CONFLICT(participant_id) DO UPDATE SET code_hash=excluded.code_hash` : Prisma.empty}`;
    return code;
  }
  throw new Error("Could not allocate a returning code");
}
