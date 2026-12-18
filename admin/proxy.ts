import { NextResponse, type NextRequest } from "next/server";
import { adminCookie, adminUpstream } from "./lib/server-api";

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (process.env.RIO_ADMIN_DEPLOYMENT !== "demo" && /^\/(competitions|dashboard|judges|rankings|rounds|settings|winners)(?:\/|$)/.test(path)) {
    const cookie = adminCookie(request.cookies.get("rio_admin_session")?.value);
    if (cookie) {
      try {
        const upstream = adminUpstream();
        const headers = new Headers({ cookie });
        if (upstream.authorization) headers.set("authorization", upstream.authorization);
        const response = await fetch(`${upstream.base}/auth/me`, { headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000) });
        if (response.ok && (await response.json()).role === "JUDGE") return NextResponse.redirect(new URL("/scoring", request.url));
      } catch { /* The workspace layout handles unavailable sessions. */ }
    }
  }
  const headers = new Headers(request.headers);
  headers.set("x-rio-admin-path", path);
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: ["/((?!api|_next|images|favicon.ico).*)"] };
