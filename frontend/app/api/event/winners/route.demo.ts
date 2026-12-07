import { hostedDemoAccess, registrationDemoConfig } from "../../../../lib/demo-access";

export async function GET(request: Request) {
  try {
    const config = registrationDemoConfig();
    const access = await hostedDemoAccess(request, config);
    if (access.denial) return access.denial;
    const response = await fetch(`${config.upstream}/api/event/winners`, { cache: "no-store", signal: AbortSignal.timeout(5000), redirect: "error" });
    if (!response.ok) throw new Error("Results unavailable");
    const weeks = await response.json() as { demo?: boolean }[];
    return Response.json(weeks.filter((week) => (week.demo === true) === (access.demo === true)), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return Response.json([], { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
