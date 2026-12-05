import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Shell } from "../../components/shell";
import { adminCookie, adminUpstream } from "../../lib/server-api";

async function session(cookie: string): Promise<{ email: string; role: "ADMIN" } | undefined> {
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
  const cookie = adminCookie((await cookies()).get("rio_admin_session")?.value);
  const account = cookie ? await session(cookie) : undefined;
  if (!account || account.role !== "ADMIN") redirect("/login");
  return <Shell email={account.email}>{children}</Shell>;
}
