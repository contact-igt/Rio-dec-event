import { readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";

const retryableStatuses = new Set([502, 503, 504]);
const retryableErrors = new Set(["ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_SOCKET"]);

export async function waitForDemoReadiness(url, token, { timeoutMs = 45_000, intervalMs = 1000 } = {}) {
  const deadline = performance.now() + timeoutMs;
  let last = "no response";
  while (performance.now() < deadline) {
    let response;
    try {
      response = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        redirect: "manual",
        signal: AbortSignal.timeout(Math.max(1, Math.min(5000, Math.ceil(deadline - performance.now())))),
      });
    } catch (error) {
      if (error.name !== "TimeoutError" && !retryableErrors.has(error.cause?.code)) {
        throw new Error("Registration readiness probe failed before receiving an HTTP response");
      }
      last = "connection unavailable or timed out";
    }
    if (response?.status === 200) {
      const state = await response.json().catch(() => null);
      if (state?.enabled !== true || state.recoveryEnabled !== true ||
          !Number.isSafeInteger(state.demoDeadline) || state.demoDeadline <= Date.now()) {
        throw new Error("Registration readiness response did not confirm an active demo and recovery");
      }
      return;
    }
    if (response) {
      last = `HTTP ${response.status}`;
      await response.body?.cancel();
      if (!retryableStatuses.has(response.status)) throw new Error(`Registration readiness probe rejected: ${last}`);
    }
    await sleep(Math.max(0, Math.min(intervalMs, deadline - performance.now())));
  }
  throw new Error(`Registration readiness timed out: ${last}`);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const token = (await readFile("/etc/rio-kolam/demo-website/proxy-token", "utf8")).trim();
    if (!token) throw new Error("Registration proxy credential is empty");
    await waitForDemoReadiness("https://13.239.85.156/api/private-test/status", token);
    console.log("Authenticated registration readiness passed.");
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
