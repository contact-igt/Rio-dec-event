import { demoHeaders, hostedDemoAccess, registrationDemoConfig, registrationGatewayOrigin, registrationRequestOrigin } from "../../../../lib/demo-access";

type Context = { params: Promise<{ path: string[] }> };

async function proxy(request: Request, { params }: Context) {
  const { path } = await params;
  const [operation] = path;
  const post = request.method === "POST";
  if (path.length !== 1 || (post ? !["member-status", "registrations", "updates", "certificate", "recovery"].includes(operation) : operation !== "status")) {
    return new Response(null, { status: 404, headers: demoHeaders });
  }
  try {
    const config = registrationDemoConfig();
    const origin = registrationRequestOrigin(request, config, true);
    if (!origin) return new Response(null, { status: 404, headers: demoHeaders });
    const fetchSite = request.headers.get("sec-fetch-site");
    if ((fetchSite && fetchSite !== "same-origin") || (post && request.headers.get("origin") !== origin)) {
      return new Response(null, { status: 403, headers: demoHeaders });
    }
    const access = await hostedDemoAccess(request, config);
    if (access.denial) return access.denial;
    if (!post && access.status) {
      return new Response(access.status.body, { headers: { ...demoHeaders, "Content-Type": "application/json" } });
    }
    const headers = new Headers({ Authorization: `Bearer ${config.token}` });
    if (access.demo) headers.set("X-RIO-Client-Demo", "true");
    if (post) {
      if (request.headers.get("content-type") !== "application/json") return new Response(null, { status: 415, headers: demoHeaders });
      headers.set("Origin", registrationGatewayOrigin(config, access.official === true));
      headers.set("Content-Type", "application/json");
    }
    const body = post ? await request.text() : undefined;
    if (body !== undefined && Buffer.byteLength(body) > 16_384) return new Response(null, { status: 413, headers: demoHeaders });
    const response = await fetch(`${config.upstream}/api/private-test/${operation}`, {
      method: request.method, headers, body, redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(15_000),
    });
    const outgoing = new Headers(demoHeaders);
    const type = response.headers.get("content-type");
    const retry = response.headers.get("retry-after");
    const disposition = response.headers.get("content-disposition");
    if (type) outgoing.set("content-type", type);
    if (retry) outgoing.set("retry-after", retry);
    if (operation === "certificate" && disposition) outgoing.set("content-disposition", disposition);
    return new Response(response.body, { status: response.status, headers: outgoing });
  } catch {
    return Response.json({ code: "REGISTRATION_UNAVAILABLE" }, { status: 503, headers: demoHeaders });
  }
}

export const GET = proxy;
export const POST = proxy;
