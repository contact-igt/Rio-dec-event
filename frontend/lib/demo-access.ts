import { timingSafeEqual } from "node:crypto";

const approvedIpGateway = "https://13.239.85.156";

export function registrationDemoConfig(environment: NodeJS.ProcessEnv = process.env) {
  if (environment.RIO_REGISTRATION_DEPLOYMENT !== "vercel" ||
      ((environment.VERCEL === "1" || environment.VERCEL_ENV !== undefined) && environment.VERCEL_ENV !== "production") ||
      environment.NODE_TLS_REJECT_UNAUTHORIZED === "0") throw new Error("Demo deployment is disabled");
  const site = exactHttpsOrigin(environment.RIO_REGISTRATION_SITE_ORIGIN);
  const upstream = exactHttpsOrigin(environment.RIO_REGISTRATION_UPSTREAM_ORIGIN, true);
  const token = environment.RIO_REGISTRATION_PROXY_TOKEN ?? "";
  const user = environment.RIO_DEMO_ACCESS_USER ?? "";
  const password = environment.RIO_DEMO_ACCESS_PASSWORD ?? "";
  if (site === upstream || !/^[a-f0-9]{64}$/.test(token) || !/^[\w.-]{3,64}$/.test(user) ||
      password.length < 24 || password.length > 128 || !/^[\x21-\x7e]+$/.test(password)) {
    throw new Error("Invalid demo access configuration");
  }
  return { site, upstream, token, credentials: Buffer.from(`${user}:${password}`).toString("base64") };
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
  const actual = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Basic ${config.credentials}`);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return new Response("Authorized demo access required", {
      status: 401, headers: { ...demoHeaders, "WWW-Authenticate": 'Basic realm="RIO registration demo", charset="UTF-8"' },
    });
  }
}
