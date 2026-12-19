import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { lstatSync, readFileSync, writeFileSync } from "node:fs";
import { isAbsolute } from "node:path";
import { Router, json, type CookieOptions, type Request } from "express";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const lifetime = 30 * 60_000;
const retryWindow = 15 * 60_000;
const cookieName = "rio_admin_session";

export type AdminAccount = { email: string; salt: Buffer; hash: Buffer; displayName?: string };
export type StaffIdentity = { role: "ADMIN"; email: string; displayName?: string } | { role: "JUDGE"; email: string; id: string; version: number };
type JudgeAuthentication = {
  account(email: string): Promise<(AdminAccount & { id: string; version: number }) | null>;
  active(id: string, version: number): Promise<boolean>;
};

function derive(password: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 48 * 1024 * 1024 }, (error, hash) =>
      error ? reject(error) : resolve(hash),
    );
  });
}

export async function verifyAdminPassword(account: AdminAccount, password: unknown) {
  return typeof password === "string" && password.length > 0 && Buffer.byteLength(password) <= 256 &&
    timingSafeEqual(await derive(password, account.salt), account.hash);
}

function validDisplayName(name: unknown): name is string {
  return typeof name === "string" && name.length > 0 && name.length <= 120 && name === name.trim() && !/[\x00-\x1f\x7f]/.test(name);
}

export async function createAdminAccount(email: string, password: string, displayName?: string): Promise<AdminAccount> {
  email = email.trim().toLowerCase();
  if (email.length > 254 || !emailPattern.test(email) || password.length < 14 ||
      Buffer.byteLength(password) > 256 || /[\r\n\0]/.test(password) || (displayName !== undefined && !validDisplayName(displayName))) {
    throw new Error("Invalid admin account input");
  }
  const salt = randomBytes(16);
  return { email, salt, hash: await derive(password, salt), displayName };
}

export function readAdminAccount(file: string | undefined, inlineJson?: string): AdminAccount {
  let raw: string;
  if (file) {
    if (!isAbsolute(file)) throw new Error("Invalid admin account configuration");
    const stat = lstatSync(file);
    if (!stat.isFile() || stat.size > 1024 || (process.platform !== "win32" && (stat.mode & 0o077))) {
      throw new Error("Invalid admin account configuration");
    }
    raw = readFileSync(file, "utf8");
  } else if (inlineJson?.trim() && Buffer.byteLength(inlineJson, "utf8") <= 1024) {
    raw = inlineJson;
  } else {
    throw new Error("Invalid admin account configuration");
  }
  const account = JSON.parse(raw) as { email?: unknown; salt?: unknown; hash?: unknown; displayName?: unknown };
  if (!account || typeof account.email !== "string" || account.email.length > 254 || !emailPattern.test(account.email) ||
    account.email !== account.email.trim().toLowerCase() || typeof account.salt !== "string" ||
    !/^[0-9a-f]{32}$/.test(account.salt) || typeof account.hash !== "string" || !/^[0-9a-f]{128}$/.test(account.hash) ||
    (account.displayName !== undefined && !validDisplayName(account.displayName))) {
    throw new Error("Invalid admin account configuration");
  }
  return { email: account.email, salt: Buffer.from(account.salt, "hex"), hash: Buffer.from(account.hash, "hex"), displayName: account.displayName };
}

function sessionKey(request: Request) {
  const cookies = request.headers.cookie?.split(";").map((value) => value.trim()).filter((value) => value.startsWith(cookieName + "="));
  const token = cookies?.length === 1 ? cookies[0].slice(cookieName.length + 1) : "";
  return /^[\da-f]{64}$/.test(token) ? createHash("sha256").update(token).digest("hex") : undefined;
}

export function adminAuth(account: AdminAccount, origin: string, now = Date.now, judges?: JudgeAuthentication, candidate?: AdminAccount, clientWorkflow = false, weeklyScoring = false) {
  if (candidate?.email === account.email) throw new Error("Administrator accounts must have distinct addresses");
  const router = Router();
  const sessions = new Map<string, { expires: number; staff: StaffIdentity }>();
  const cookie: CookieOptions = { httpOnly: true, secure: new URL(origin).protocol === "https:", sameSite: "strict", path: "/" };
  let inFlight = 0;
  const limits = { ADMIN: { end: 0, attempts: 0 }, JUDGE: { end: 0, attempts: 0 } };
  const judgeLimits = new Map<string, { end: number; attempts: number }>();
  const loginPaths = judges ? ["/auth/login", "/auth/judge-login"] : "/auth/login";
  function sameOrigin(request: Request) {
    const site = request.get("Sec-Fetch-Site");
    return request.get("Origin") === origin && (!site || site === "same-origin");
  }
  router.post(loginPaths, (request, response, next) => {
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
    const judgeLogin = request.path === "/auth/judge-login";
    const normalized = email.trim().toLowerCase();
    const limit = judgeLogin ? limits.JUDGE : limits.ADMIN;
    if (nowMs >= limit.end) { limit.end = nowMs + retryWindow; limit.attempts = 0; if (judgeLogin) judgeLimits.clear(); }
    const personLimit = judgeLogin ? judgeLimits.get(normalized) ?? { end: limit.end, attempts: 0 } : limit;
    if (personLimit.attempts >= 5 || limit.attempts >= (judgeLogin ? 60 : 5) || inFlight >= 2) {
      response.set("Retry-After", inFlight >= 2 ? "2" : String(Math.ceil((limit.end - nowMs) / 1000)));
      return response.status(429).json({ code: "LOGIN_RATE_LIMITED" });
    }
    limit.attempts++;
    if (judgeLogin) { personLimit.attempts++; judgeLimits.set(normalized, personLimit); }
    inFlight++;
    let staff: StaffIdentity | undefined;
    try {
      const judge = judgeLogin ? await judges?.account(normalized) : undefined;
      const selected = judge ?? (!judgeLogin && candidate?.email === normalized ? candidate : account);
      const hash = await derive(password, selected.salt);
      if (timingSafeEqual(hash, selected.hash) && normalized === selected.email) {
        if (judge) staff = { role: "JUDGE", email: judge.email, id: judge.id, version: judge.version };
        else if (!judgeLogin) staff = { role: "ADMIN", email: selected.email, displayName: selected.displayName };
      }
    } finally {
      inFlight--;
    }
    if (!staff) return response.status(401).json({ code: "INVALID_CREDENTIALS" });
    if (judgeLogin) judgeLimits.delete(normalized);
    const old = sessionKey(request);
    if (old) sessions.delete(old);
    for (const [key, session] of sessions) if (session.expires <= now()) sessions.delete(key);
    if (sessions.size >= 64) return response.status(429).json({ code: "SESSION_LIMIT" });
    const token = randomBytes(32).toString("hex");
    sessions.set(createHash("sha256").update(token).digest("hex"), { expires: now() + lifetime, staff });
    response.cookie(cookieName, token, { ...cookie, maxAge: lifetime });
    return response.json({ email: staff.email, role: staff.role, displayName: staff.role === "ADMIN" ? staff.displayName : undefined });
  });
  router.post("/auth/logout", (request, response) => {
    if (!sameOrigin(request)) return response.status(403).json({ code: "ORIGIN_NOT_ALLOWED" });
    const key = sessionKey(request);
    if (key) sessions.delete(key);
    response.clearCookie(cookieName, cookie);
    return response.status(204).end();
  });
  router.use(async (request, response, next) => {
    const key = sessionKey(request);
    const session = key ? sessions.get(key) : undefined;
    if (!session || session.expires <= now() ||
        (session.staff.role === "JUDGE" && !await judges?.active(session.staff.id, session.staff.version))) {
      if (key) sessions.delete(key);
      return response.status(401).json({ code: "AUTH_REQUIRED" });
    }
    if (request.method !== "GET" && request.method !== "HEAD" && !sameOrigin(request)) {
      return response.status(403).json({ code: "ORIGIN_NOT_ALLOWED" });
    }
    response.locals.staff = session.staff;
    next();
  });
  router.get("/auth/me", (_request, response) => {
    const staff = response.locals.staff as StaffIdentity;
    return response.json({ email: staff.email, role: staff.role, displayName: staff.role === "ADMIN" ? staff.displayName : undefined,
      ...(judges ? { judging: true } : {}), ...(clientWorkflow ? { clientWorkflow: true } : {}), ...(weeklyScoring ? { weeklyScoring: true } : {}) });
  });
  return router;
}

if (import.meta.main) {
  try {
    const [emailOrMode, file, label] = process.argv.slice(2);
    if (!file || !isAbsolute(file) || process.stdin.isTTY) throw new Error("Invalid provisioning arguments");
    const input = readFileSync(0, "utf8").replace(/\r?\n$/, "");
    const { email, password, displayName } = emailOrMode === "--candidate"
      ? JSON.parse(input) as { email: string; password: string; displayName: string }
      : { email: emailOrMode, password: input, displayName: label };
    if (emailOrMode === "--candidate" && !validDisplayName(displayName)) throw new Error("A candidate display name is required");
    const { salt, hash, email: normalized } = await createAdminAccount(email, password, displayName);
    writeFileSync(file, JSON.stringify({ email: normalized, salt: salt.toString("hex"), hash: hash.toString("hex"), displayName }),
      { flag: "wx", mode: 0o600 });
    console.log("Initial admin account file created.");
  } catch {
    console.error("Could not provision the admin account. Supply a masked password pipe and a new protected absolute file path.");
    process.exitCode = 1;
  }
}
