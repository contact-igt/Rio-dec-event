import { randomBytes, scryptSync } from "node:crypto";
import { readFileSync } from "node:fs";

const password = process.stdin.isTTY ? "" : readFileSync(0, "utf8").replace(/\r?\n$/, "");
if (password.length < 14 || Buffer.byteLength(password) > 256 || /[\r\n\0]/.test(password)) {
  console.error("Supply your selected password through a masked prompt (at least 14 characters, at most 256 UTF-8 bytes).");
  process.exit(1);
}
const salt = randomBytes(16);
const hash = scryptSync(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 48 * 1024 * 1024 });
console.log(`RIO_ADMIN_DEMO_PASSWORD_VERIFIER=${salt.toString("hex")}.${hash.toString("hex")}`);
console.log(`RIO_ADMIN_DEMO_SESSION_KEY=${randomBytes(32).toString("hex")}`);
