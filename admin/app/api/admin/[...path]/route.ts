import { type NextRequest } from "next/server";
import { adminCookie, adminUpstream } from "../../../../lib/server-api";
import { adminImageOrigin } from "../../../../lib/upstream";
import { demoAccount, demoAuthentication, demoCookie } from "../../../../lib/demo-auth";
import { demoRead } from "../../../../lib/demo-data";
import { submissionReferencePattern as adminId } from "../../../../lib/api";

type Context = { params: Promise<{ path: string[] }> };
const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" };
const participantId = /^RIO(?:00[1-9]|0[1-9][0-9]|[1-9][0-9]{2,18}|-[a-f0-9-]{36})$/;
const competitionId = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const shortlistRound = /^(?:[1-9]\d{0,3}|final)$/;

function allowed(path: string[], method: string): boolean {
  const [group, id, images, kind] = path;
  if (group === "competitions") {
    if (path.length === 1 || path.length === 2 && competitionId.test(id)) return ["GET", "POST"].includes(method);
    if (competitionId.test(id) && images === "lifecycle") return path.length === 3 && method === "POST";
    if (competitionId.test(id) && images === "sponsors") return path.length === 3 && ["GET","POST"].includes(method) ||
      path.length === 5 && method === "GET" && competitionId.test(kind) && path[4] === "logo";
    if (competitionId.test(id) && images === "history" && path[3] === "workflow") return method === "GET" && allowed(path.slice(3),method);
    if ((competitionId.test(id) || id === "legacy") && images === "history" && path[3] === "recovery") return allowed(path.slice(3),method);
    if (method !== "GET" || !(competitionId.test(id) || id === "legacy") || images !== "history") return false;
    const [area, reference, category, photo] = path.slice(3);
    if (path.length === 4) return ["overview", "awards", "dashboard", "rounds", "participants", "submissions"].includes(area);
    if (path.length === 5) return area === "participants" && participantId.test(reference) ||
      area === "submissions" && adminId.test(reference) || area === "rankings" && /^(?:[1-9]|[1-4]\d|5[0-3])$/.test(reference);
    return path.length === 7 && area === "submissions" && adminId.test(reference) && category === "images" &&
      (photo === "MAIN" || photo === "VERIFICATION");
  }
  if (group === "workflow") return (path.length === 1 && method === "GET") ||
    (path.length === 3 && id === "instagram" && participantId.test(images) && ["GET","POST"].includes(method)) ||
    (path.length === 3 && id === "entry" && adminId.test(images)) ||
    (path.length === 3 && method === "GET" && id === "shortlist" && shortlistRound.test(images)) ||
    (path.length === 2 && method === "POST" && ["final","schedule"].includes(id)) ||
    (path.length === 4 && ((method === "POST" && id === "shortlist" && shortlistRound.test(images) && ["select","approve","publish","reopen","skip","restore"].includes(kind)) ||
      (method === "POST" && id === "entry" && adminId.test(images) && kind === "approve-correction") ||
      (method === "GET" && id === "final" && images === "certificate" && /^(?:[1-9]|1[0-9]|20)$/.test(kind))));
  if (group === "recovery") return (method === "GET" && path.length === 1) ||
    (method === "POST" && path.length === 2 && /^[a-f0-9-]{36}$/.test(id));
  if (group === "judges") return path.length === 1 || (method === "POST" && path.length === 2 && /^[a-f0-9-]{36}$/.test(id));
  if (group === "results") return /^[1-3]$/.test(id) && (path.length === 2 ||
    (method === "GET" && path.length === 4 && images === "certificate" && /^(?:[1-9]|1[0-9]|20)$/.test(kind)));
  if (group === "judging") return (path.length === 3 && ((id === "weeks" && /^[1-9]\d?$/.test(images)) || (id === "entries" && adminId.test(images)))) ||
    (method === "POST" && path.length === 4 && id === "entries" && adminId.test(images) && kind === "correction");
  if (method === "POST") return path.length === 2 && group === "auth" && ["login", "judge-login", "logout"].includes(id);
  if (path.length === 1) return ["dashboard", "participants", "rounds", "submissions"].includes(group);
  if (path.length === 2) return (group === "auth" && id === "me") || (group === "participants" && (id === "export.csv" || participantId.test(id))) ||
    (group === "submissions" && adminId.test(id));
  return path.length === 4 && group === "submissions" && adminId.test(id) && images === "images" &&
    (kind === "MAIN" || kind === "VERIFICATION");
}

async function proxy(request: NextRequest, context: Context) {
  const { path } = await context.params;
  if (!allowed(path, request.method)) return Response.json({ code: "NOT_FOUND" }, { status: 404, headers });
  try {
    if (process.env.RIO_ADMIN_DEPLOYMENT === "demo") {
      if (["competitions", "judges", "judging", "results", "workflow"].includes(path[0]) || path[1] === "judge-login") return Response.json({ code: "NOT_FOUND" }, { status: 404, headers });
      if (request.method === "POST") return await demoAuthentication(request, path[1]);
      const account = demoAccount(request.cookies.get(demoCookie)?.value);
      if (!account) return Response.json({ code: "AUTH_REQUIRED" }, { status: 401, headers });
      if (path[0] === "auth") return Response.json(account, { headers });
      return demoRead(path, request.nextUrl.searchParams);
    }
    const upstream = adminUpstream();
    if (upstream.siteOrigin && request.method === "POST" &&
        (request.headers.get("origin") !== upstream.siteOrigin ||
          (request.headers.has("sec-fetch-site") && request.headers.get("sec-fetch-site") !== "same-origin"))) {
      return Response.json({ code: "ORIGIN_NOT_ALLOWED" }, { status: 403, headers });
    }
    const forward = new Headers();
    if (upstream.authorization) forward.set("authorization", upstream.authorization);
    const cookie = adminCookie(request.cookies.get("rio_admin_session")?.value);
    if (cookie) forward.set("cookie", cookie);
    for (const name of ["origin", "sec-fetch-site", "content-type", "x-rio-competition","x-rio-view-competition"]) {
      const value = request.headers.get(name);
      if (value) forward.set(name, value);
    }
    const init: RequestInit & { duplex?: "half" } = {
      method: request.method, headers: forward, cache: "no-store", redirect: "manual",
      signal: AbortSignal.timeout(10_000),
    };
    if (request.method === "POST" && request.body) { init.body = request.body; init.duplex = "half"; }
    const signedImage = path[0] === "submissions" && path.length === 4 ||
      path[0] === "competitions" && path.length === 7 && path[3] === "submissions";
    const selection = request.nextUrl.searchParams.get("viewCompetition");
    const participantExport = path[0] === "participants" && path[1] === "export.csv";
    if ((signedImage || participantExport || path[0] === "workflow" && path[2] === "certificate") && selection) forward.set("x-rio-view-competition",selection);
    const variant = request.nextUrl.searchParams.get("variant");
    const query = signedImage ? (variant === "preview" || variant === "view" ? `?variant=${variant}` : "")
      : participantExport || path[0] !== "competitions" && path.length === 4 ? "" : request.nextUrl.search;
    const response = await fetch(`${upstream.base}/${path.map(encodeURIComponent).join("/")}${query}`, init);
    const outgoing = new Headers(headers);
    const type = response.headers.get("content-type");
    if (type) outgoing.set("content-type", type);
    const disposition = response.headers.get("content-disposition");
    if ((["results","workflow"].includes(path[0]) && path[2] === "certificate" ||
        path[0] === "competitions" && path[5] === "certificate" || participantExport) && disposition) outgoing.set("content-disposition", disposition);
    for (const cookie of response.headers.getSetCookie()) outgoing.append("set-cookie", cookie);
    const retry = response.headers.get("retry-after");
    if (retry) outgoing.set("retry-after", retry);
    if (response.status === 302 && signedImage) {
      const location = new URL(response.headers.get("location") ?? "");
      if (location.origin !== adminImageOrigin(process.env) || location.username || location.password ||
          !location.pathname.startsWith("/private-photo-tests/") || !location.searchParams.has("X-Amz-Signature")) {
        return Response.json({ code: "ADMIN_UNAVAILABLE" }, { status: 503, headers });
      }
      outgoing.set("location", location.href);
    }
    return new Response(response.body, { status: response.status, headers: outgoing });
  } catch {
    return Response.json({ code: "ADMIN_UNAVAILABLE" }, { status: 503, headers });
  }
}

export const GET = proxy;
export const POST = proxy;
