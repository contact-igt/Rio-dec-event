import { registrationDemoConfig } from "../../../../lib/demo-access";

export async function GET() {
  try {
    const { upstream } = registrationDemoConfig();
    const response = await fetch(`${upstream}/api/event/winners`, { cache: "no-store", signal: AbortSignal.timeout(5000), redirect: "error" });
    if (!response.ok) throw new Error("Results unavailable");
    return Response.json(await response.json(), { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json([], { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
