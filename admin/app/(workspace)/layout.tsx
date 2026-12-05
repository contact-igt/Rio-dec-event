import type { ReactNode } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { Shell } from "../../components/shell";
import { adminCookie, adminUpstream } from "../../lib/server-api";
import { demoAccount, demoCookie } from "../../lib/demo-auth";
import type { StaffProfile } from "../../lib/api";

async function session(cookie: string): Promise<StaffProfile | undefined> {
  try {
    const upstream = adminUpstream();
    const headers = new Headers({ cookie });
    if (upstream.authorization) headers.set("authorization", upstream.authorization);
    const result = await fetch(upstream.base + "/auth/me", {
      headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000),
    });
    if (result.ok) return await result.json();
  } catch { /* A missing service must not expose the workspace. */ }
}

export default async function Workspace({ children }: { children: ReactNode }) {
  const jar = await cookies();
  const demo = process.env.RIO_ADMIN_DEPLOYMENT === "demo";
  const cookie = adminCookie(jar.get("rio_admin_session")?.value);
  let account;
  try {
    account = demo ? demoAccount(jar.get(demoCookie)?.value) : cookie ? await session(cookie) : undefined;
  } catch { redirect("/login"); }
  if (!account || (account.role !== "ADMIN" && account.role !== "JUDGE")) redirect("/login");
  if (account.role === "JUDGE") {
    const path = (await headers()).get("x-rio-admin-path") ?? "";
    if (!/^\/(participants|gallery|scoring)(?:\/|$)/.test(path)) redirect("/scoring");
  }
  return <Shell profile={account} demo={demo}>{children}</Shell>;
}
