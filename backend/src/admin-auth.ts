import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { lstatSync, readFileSync, writeFileSync } from "node:fs";
import { isAbsolute } from "node:path";
import { Router, json, type CookieOptions, type Request } from "express";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const lifetime = 30 * 60_000;
const retryWindow = 15 * 60_000;
const cookieName = "rio_admin_session";

export type AdminAccount = { email: string; salt: Buffer; hash: Buffer };

function derive(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 48 * 1024 * 1024 }, (error, hash) =>
      error ? reject(error) : resolve(hash),
    );
  });
}

export async function createAdminAccount(email: string, password: string): Promise<AdminAccount> {
  email = email.trim().toLowerCase();
  if (email.length > 254 || !emailPattern.test(email) || password.length < 14 ||
      Buffer.byteLength(password) > 256 || /[\r\n\0]/.test(password)) throw new Error("Invalid admin account input");
  const salt = randomBytes(16);
  return { email, salt, hash: await derive(password, salt) };
}

export function readAdminAccount(file: string | undefined): AdminAccount {
  if (!file || !isAbsolute(file)) throw new Error("Invalid admin account configuration");
  const stat = lstatSync(file);
  if (!stat.isFile() || stat.size > 1024 || (process.platform !== "win32" && (stat.mode & 0o077))) {
    throw new Error("Invalid admin account configuration");
  }
  const account = JSON.parse(readFileSync(file, "utf8")) as { email?: unknown; salt?: unknown; hash?: unknown };
  if (!account || typeof account.email !== "string" || account.email.length > 254 || !emailPattern.test(account.email) ||
    account.email !== account.email.trim().toLowerCase() || typeof account.salt !== "string" ||
    !/^[0-9a-f]{32}$/.test(account.salt) || typeof account.hash !== "string" || !/^[0-9a-f]{128}$/.test(account.hash)) {
    throw new Error("Invalid admin account configuration");
  }
  return { email: account.email, salt: Buffer.from(account.salt, "hex"), hash: Buffer.from(account.hash, "hex") };
}

function sessionKey(request: Request) {
  const cookies = request.headers.cookie?.split(";").map((value) => value.trim()).filter((value) => value.startsWith(cookieName + "="));
  const token = cookies?.length === 1 ? cookies[0].slice(cookieName.length + 1) : "";
  return /^[\da-f]{64}$/.test(token) ? createHash("sha256").update(token).digest("hex") : undefined;
}

export function adminAuth(account: AdminAccount, origin: string, now = Date.now) {
  const router = Router();
  const sessions = new Map<string, number>();
  const cookie: CookieOptions = { httpOnly: true, secure: new URL(origin).protocol === "https:", sameSite: "strict", path: "/" };
  let nextWindow = 0;
  let attempts = 0;
  let inFlight = 0;
  function validSession(request: Request) {
    const key = sessionKey(request);
    if (key && (sessions.get(key) ?? 0) > now()) return key;
    if (key) sessions.delete(key);
    return undefined;
  }
  function sameOrigin(request: Request) {
    const site = request.get("Sec-Fetch-Site");
    return request.get("Origin") === origin && (!site || site === "same-origin");
  }
  router.post("/auth/login", (request, response, next) => {
    if (!sameOrigin(request)) return response.status(403).json({ code: "ORIGIN_NOT_ALLOWED" });
    if (!request.is("application/json")) return response.status(415).json({ code: "JSON_REQUIRED" });
    next();
  }, json({ limit: "1kb", inflate: false }), async (request, response) => {
    const { email, password } = request.body ?? {};
    if (typeof email !== "string" || email.length > 254 || !emailPattern.test(email.trim()) ||
      typeof password !== "string" || !password || Buffer.byteLength(password) > 256) {
      return response.status(400).json({ code: "INVALID_INPUT" });
    }
    const nowMs = now();
    if (nowMs >= nextWindow) { nextWindow = nowMs + retryWindow; attempts = 0; }
    if (attempts >= 5 || inFlight >= 2) {
      response.set("Retry-After", inFlight >= 2 ? "2" : String(Math.ceil((nextWindow - nowMs) / 1000)));
      return response.status(429).json({ code: "LOGIN_RATE_LIMITED" });
    }
    attempts++;
    inFlight++;
    let matched: boolean;
    try {
      const hash = await derive(password, account.salt);
      matched = timingSafeEqual(hash, account.hash) && email.trim().toLowerCase() === account.email;
    } finally {
      inFlight--;
    }
    if (!matched) return response.status(401).json({ code: "INVALID_CREDENTIALS" });
    const old = sessionKey(request);
    if (old) sessions.delete(old);
    for (const [key, endsAt] of sessions) if (endsAt <= now()) sessions.delete(key);
    if (sessions.size >= 64) return response.status(429).json({ code: "SESSION_LIMIT" });
    const token = randomBytes(32).toString("hex");
    sessions.set(createHash("sha256").update(token).digest("hex"), now() + lifetime);
    response.cookie(cookieName, token, { ...cookie, maxAge: lifetime });
    return response.json({ email: account.email, role: "ADMIN" });
  });
  router.post("/auth/logout", (request, response) => {
    if (!sameOrigin(request)) return response.status(403).json({ code: "ORIGIN_NOT_ALLOWED" });
    const key = sessionKey(request);
    if (key) sessions.delete(key);
    response.clearCookie(cookieName, cookie);
    return response.status(204).end();
  });
  router.use((request, response, next) => {
    if (!validSession(request)) return response.status(401).json({ code: "AUTH_REQUIRED" });
    next();
  });
  router.get("/auth/me", (_request, response) => response.json({ email: account.email, role: "ADMIN" }));
  return router;
}

if (import.meta.main) {
  try {
    const [email, file] = process.argv.slice(2);
    if (!file || !isAbsolute(file) || process.stdin.isTTY) throw new Error("Invalid provisioning arguments");
    const input = readFileSync(0, "utf8").replace(/\r?\n$/, "");
    const { salt, hash, email: normalized } = await createAdminAccount(email, input);
    writeFileSync(file, JSON.stringify({ email: normalized, salt: salt.toString("hex"), hash: hash.toString("hex") }),
      { flag: "wx", mode: 0o600 });
    console.log("Initial admin account file created.");
  } catch {
    console.error("Could not provision the admin account. Supply a masked password pipe and a new protected absolute file path.");
    process.exitCode = 1;
  }
}
