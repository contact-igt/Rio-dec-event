import "server-only";
import { createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { httpsOrigin } from "./upstream";

export const demoCookie = "__Host-rio_admin_demo";
const lifetime = 30 * 60;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const cookieAttributes = "Path=/; Secure; HttpOnly; SameSite=Strict";
const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" };
let attempts = 0;
let inFlight = 0;
let windowEnd = 0;

function configuration() {
  if (process.env.RIO_ADMIN_DEPLOYMENT !== "demo" ||
      ((process.env.VERCEL === "1" || process.env.VERCEL_ENV !== undefined) && process.env.VERCEL_ENV !== "production")) {
    throw new Error("Standalone admin demo is disabled");
  }
  const site = httpsOrigin(process.env.RIO_ADMIN_SITE_ORIGIN);
  const email = process.env.RIO_ADMIN_DEMO_EMAIL?.trim().toLowerCase() ?? "";
  const verifier = process.env.RIO_ADMIN_DEMO_PASSWORD_VERIFIER ?? "";
  const secret = process.env.RIO_ADMIN_DEMO_SESSION_KEY ?? "";
  if (email.length > 254 || !emailPattern.test(email) || !/^[a-f0-9]{32}\.[a-f0-9]{128}$/.test(verifier) ||
      !/^[a-f0-9]{64}$/.test(secret)) throw new Error("Invalid standalone admin configuration");
  const [salt, hash] = verifier.split(".");
  const key = createHmac("sha256", Buffer.from(secret, "hex")).update(JSON.stringify([site, email, verifier])).digest();
  return { site, email, salt: Buffer.from(salt, "hex"), hash: Buffer.from(hash, "hex"), key };
}

function signature(payload: string, key: Buffer) {
  return createHmac("sha256", key).update(payload).digest("hex");
}

export function demoAccount(cookie: string | undefined) {
  const config = configuration();
  if (!cookie || !/^\d{10}\.[a-f0-9]{32}\.[a-f0-9]{64}$/.test(cookie)) return undefined;
  const [expires, nonce, proof] = cookie.split(".");
  const now = Math.floor(Date.now() / 1000);
  if (Number(expires) <= now || Number(expires) > now + lifetime ||
      !timingSafeEqual(Buffer.from(proof, "hex"), Buffer.from(signature(`${expires}.${nonce}`, config.key), "hex"))) return undefined;
  return { email: config.email, role: "ADMIN" as const };
}

export async function demoAuthentication(request: Request, action: string) {
  const config = configuration();
  const fetchSite = request.headers.get("sec-fetch-site");
  if (request.headers.get("origin") !== config.site || (fetchSite && fetchSite !== "same-origin")) {
    return Response.json({ code: "ORIGIN_NOT_ALLOWED" }, { status: 403, headers });
  }
  if (action === "logout") {
    return new Response(null, { status: 204, headers: { ...headers, "Set-Cookie": `${demoCookie}=; Max-Age=0; ${cookieAttributes}` } });
  }
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return Response.json({ code: "JSON_REQUIRED" }, { status: 415, headers });
  }
  const body = request.body?.getReader();
  let input: { email?: unknown; password?: unknown } | null;
  try {
    let bytes = 0;
    const chunks: Uint8Array[] = [];
    while (body) {
      const chunk = await body.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > 2048) {
        await body.cancel();
        return Response.json({ code: "INVALID_INPUT" }, { status: 413, headers });
      }
      chunks.push(chunk.value);
    }
    input = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return Response.json({ code: "INVALID_INPUT" }, { status: 400, headers });
  }
  const { email, password } = input ?? {};
  if (typeof email !== "string" || email.length > 254 || !emailPattern.test(email.trim()) ||
      typeof password !== "string" || !password || Buffer.byteLength(password) > 256) {
    return Response.json({ code: "INVALID_INPUT" }, { status: 400, headers });
  }
  const now = Date.now();
  if (now >= windowEnd) { attempts = 0; windowEnd = now + 15 * 60_000; }
  if (attempts >= 5 || inFlight >= 2) {
    const retry = inFlight >= 2 ? 2 : Math.ceil((windowEnd - now) / 1000);
    return Response.json({ code: "LOGIN_RATE_LIMITED" }, { status: 429, headers: { ...headers, "Retry-After": String(retry) } });
  }
  attempts++;
  inFlight++;
  let matches: boolean;
  try {
    const proof = await new Promise<Buffer>((resolve, reject) => {
      scrypt(password, config.salt, 64, { N: 32768, r: 8, p: 3, maxmem: 48 * 1024 * 1024 },
        (error, hash) => error ? reject(error) : resolve(hash));
    });
    matches = timingSafeEqual(proof, config.hash) && email.trim().toLowerCase() === config.email;
  } finally { inFlight--; }
  if (!matches) return Response.json({ code: "INVALID_CREDENTIALS" }, { status: 401, headers });
  const payload = `${Math.floor(Date.now() / 1000) + lifetime}.${randomBytes(16).toString("hex")}`;
  const cookie = `${demoCookie}=${payload}.${signature(payload, config.key)}; Max-Age=${lifetime}; ${cookieAttributes}`;
  return Response.json({ email: config.email, role: "ADMIN" }, { headers: { ...headers, "Set-Cookie": cookie } });
}
