import { timingSafeEqual } from "node:crypto";

const approvedIpGateway = "https://13.239.85.156";

export function registrationDemoConfig(environment: NodeJS.ProcessEnv = process.env) {
  if (environment.RIO_REGISTRATION_DEPLOYMENT !== "vercel" ||
      ((environment.VERCEL === "1" || environment.VERCEL_ENV !== undefined) && environment.VERCEL_ENV !== "production") ||
      environment.NODE_TLS_REJECT_UNAUTHORIZED === "0") throw new Error("Demo deployment is disabled");
  const site = exactHttpsOrigin(environment.RIO_REGISTRATION_SITE_ORIGIN);
  const upstream = exactHttpsOrigin(environment.RIO_REGISTRATION_UPSTREAM_ORIGIN, true);
  const token = environment.RIO_REGISTRATION_PROXY_TOKEN ?? "";
  const profile = environment.RIO_REGISTRATION_PROFILE ?? "auto";
  if (!["auto","demo","official"].includes(profile) || site===upstream || !/^[a-f0-9]{64}$/.test(token)) {
    throw new Error("Invalid hosted registration configuration");
  }
  if (profile==="official") return { site,upstream,token,official:true,credentials:"" };
  const user = environment.RIO_DEMO_ACCESS_USER ?? "";
  const password = environment.RIO_DEMO_ACCESS_PASSWORD ?? "";
  if (!/^[\w.-]{3,64}$/.test(user) ||
      password.length < 24 || password.length > 128 || !/^[\x21-\x7e]+$/.test(password)) {
    throw new Error("Invalid demo access configuration");
  }
  return { site, upstream, token, official:false, automatic:profile==="auto", credentials: Buffer.from(`${user}:${password}`).toString("base64") };
}

function exactHttpsOrigin(value: string | undefined, allowApprovedIp = false) {
  if (allowApprovedIp && value === approvedIpGateway) return value;
  const url = new URL(value ?? "");
  if (url.protocol !== "https:" || url.origin !== value || url.port ||
      !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(url.hostname)) throw new Error("Invalid demo origin");
  return url.origin;
}

export const demoHeaders = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };

export function demoAccessDenial(request: Request, config: ReturnType<typeof registrationDemoConfig>) {
  if (request.headers.get("host") !== new URL(config.site).host) {
    return new Response(null, { status: 404, headers: demoHeaders });
  }
  if (config.official) return;
  const actual = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Basic ${config.credentials}`);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return new Response("Authorized demo access required", {
      status: 401, headers: { ...demoHeaders, "WWW-Authenticate": 'Basic realm="RIO registration demo", charset="UTF-8"' },
    });
  }
}

export async function hostedDemoAccess(request: Request, config: ReturnType<typeof registrationDemoConfig>) {
  const legacyDenial = demoAccessDenial(request, config);
  if (legacyDenial?.status === 404) return { denial: legacyDenial };
  try {
    const status = await fetch(`${config.upstream}/api/private-test/status`, {
      headers: { Authorization: `Bearer ${config.token}` }, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000),
    });
    const data = await status.clone().json();
    if (config.official) {
      if (status.ok && data?.enabled===true && data.official===true && data.demoDeadline===undefined) return { official:true,status };
      return { denial:new Response("Registration is currently unavailable.",{ status:503,headers:demoHeaders }) };
    }
    if (data?.official===true) {
      if (config.automatic && status.ok && data.enabled===true && data.demoDeadline===undefined) return { official:true,status };
      return { denial:new Response(null,{ status:503,headers:demoHeaders }) };
    }
    if (status.ok && data?.enabled === true && data.demoDeadline === undefined) return { denial: legacyDenial };
    if (Number.isSafeInteger(data?.demoDeadline) && (status.ok || status.status === 403)) {
      if (!status.ok || Date.now() >= data.demoDeadline) {
        return { denial: new Response("The client demo has ended.", { status: 403, headers: demoHeaders }) };
      }
      if (data.enabled === true) return { demo: true, status };
    }
  } catch {
    // The isolated profile has not been verified.
  }
  return { denial: new Response("Registration is temporarily unavailable. Please try again shortly.", { status: 503, headers: demoHeaders }) };
}
