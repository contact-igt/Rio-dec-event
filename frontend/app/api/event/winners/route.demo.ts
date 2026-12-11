import { hostedDemoAccess, registrationDemoConfig } from "../../../../lib/demo-access";

export async function GET(request: Request) {
  try {
    const config = registrationDemoConfig();
    const access = await hostedDemoAccess(request, config);
    if (access.denial) return access.denial;
    const query = new URL(request.url).searchParams;
    const logo = query.get("logo");
    if (logo) {
      if (!access.demo || !/^[a-f0-9-]{36}$/.test(logo)) return new Response(null,{ status:404 });
      const image = await fetch(`${config.upstream}/api/event/winners?logo=${encodeURIComponent(logo)}`,{ cache:"no-store",signal:AbortSignal.timeout(5000),redirect:"error" });
      if (!image.ok || image.headers.get("content-type")!=="image/webp") return new Response(null,{ status:404 });
      return new Response(image.body,{ headers:{ "Content-Type":"image/webp","Cache-Control":"no-store","X-Content-Type-Options":"nosniff" } });
    }
    const workflow = query.get("workflow") === "1";
    if (workflow && !access.demo) return Response.json({ active: false }, { headers: { "Cache-Control": "no-store" } });
    const response = await fetch(`${config.upstream}/api/event/winners${workflow ? "?workflow=1" : ""}`, { cache: "no-store", signal: AbortSignal.timeout(5000), redirect: "error" });
    if (!response.ok) throw new Error("Results unavailable");
    if (workflow) {
      const payload = await response.json();
      return Response.json(payload.demo ? payload : { active: false }, { headers: { "Cache-Control": "no-store" } });
    }
    const weeks = await response.json() as { demo?: boolean }[];
    return Response.json(weeks.filter((week) => (week.demo === true) === (access.demo === true)), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return Response.json([], { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
