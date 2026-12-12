import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

try {
  const gateway = "https://13.239.85.156";
  const proxy = (await readFile("/etc/rio-kolam/demo-website/proxy-token", "utf8")).trim();
  const operator = (await readFile("/etc/rio-kolam/official/operator-token", "utf8")).trim();
  const read = (url, token) => fetch(url, {
    ...(token ? { headers: { Authorization: "Bearer " + token } } : {}),
    redirect: "error", signal: AbortSignal.timeout(5000),
  });
  const status = await read(gateway + "/api/private-test/status", proxy);
  assert.equal(status.status, 200);
  const registration = await status.json();
  assert.equal(registration.official, true);
  assert.equal(registration.recoveryEnabled, true);
  assert.equal(registration.demoDeadline, undefined);

  const snapshot = await read(gateway + "/api/event/winners?workflow=1");
  assert.equal(snapshot.status, 200);
  assert.deepEqual(await snapshot.json(), { reusable: true, demo: false, active: false });
  const photo = "http://127.0.0.1:4001/api/official-profile";
  const internal = await read(photo, operator);
  assert.deepEqual(await internal.json(), { official: true });
  assert.equal((await read(photo)).status, 401);
  assert.equal((await read(gateway + "/api/admin/competitions")).status, 401);
  console.log("Authenticated official readiness passed. The public snapshot has no active competition.");
} catch {
  console.error("Official readiness or access verification failed.");
  process.exitCode = 1;
}
