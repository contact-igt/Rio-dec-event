import { hostedDemoAccess, registrationDemoConfig } from "../../../../lib/demo-access";

export async function GET(request: Request) {
  try {
    const config = registrationDemoConfig();
    const access = await hostedDemoAccess(request, config);
    if (access.denial) return access.denial;
    const workflow = new URL(request.url).searchParams.get("workflow") === "1";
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
