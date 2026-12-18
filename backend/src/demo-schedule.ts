import type { Prisma } from "./generated/prisma/client.js";

export async function demoAccessDeadline(db: Prisma.TransactionClient, fallback: number) {
  const [row] = await db.$queryRaw<{ deadline: Date | null }[]>`
    SELECT demo_access_until AS deadline FROM public.competition_workflow WHERE id`;
  return row?.deadline?.getTime() ?? fallback;
}
