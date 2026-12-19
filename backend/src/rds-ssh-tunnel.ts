import { spawn, type ChildProcess } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createConnection } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

const sshHostPattern = /^[a-zA-Z0-9](?:[a-zA-Z0-9.-]{0,251}[a-zA-Z0-9])?$/;
const sshUserPattern = /^[a-z_][a-z0-9_-]{0,31}$/;
const ed25519KeyPattern = /^ssh-ed25519 [A-Za-z0-9+/=]+(?: [^\r\n]+)?$/;

export type RdsSshTunnelConfig = {
  sshHost: string;
  sshUser: string;
  privateKey: string;
  hostPublicKey: string;
  rdsHost: string;
  localPort: number;
  remotePort: number;
};

function normalizeMultilineSecret(raw: string | undefined) {
  if (!raw?.trim()) return "";
  const normalized = raw.includes("\\n") && !raw.includes("\n")
    ? raw.replace(/\\n/g, "\n")
    : raw;
  return normalized.endsWith("\n") ? normalized : `${normalized}\n`;
}

export function resolveRdsSshTunnelConfig(environment: NodeJS.ProcessEnv = process.env): RdsSshTunnelConfig {
  const sshHost = environment.RIO_SSH_HOST?.trim() ?? "";
  const sshUser = environment.RIO_SSH_USER?.trim() ?? "";
  const rdsHost = environment.RIO_RDS_HOST?.trim() ?? "";
  const privateKey = normalizeMultilineSecret(environment.RIO_SSH_PRIVATE_KEY);
  const hostPublicKey = (environment.RIO_SSH_HOST_PUBLIC_KEY?.trim() ?? "").replace(/\r?\n$/, "");
  const localPort = Number(environment.RIO_RDS_TUNNEL_PORT ?? 15432);
  const remotePort = 5432;

  if (!sshHostPattern.test(sshHost) || !sshUserPattern.test(sshUser) || !sshHostPattern.test(rdsHost) ||
      !privateKey.includes("-----BEGIN") || !privateKey.includes("PRIVATE KEY-----") ||
      !ed25519KeyPattern.test(hostPublicKey) ||
      !Number.isInteger(localPort) || localPort < 1 || localPort > 65535) {
    throw new Error("Invalid RDS SSH tunnel configuration");
  }

  return { sshHost, sshUser, privateKey, hostPublicKey, rdsHost, localPort, remotePort };
}

export function buildSshArgs(
  config: Pick<RdsSshTunnelConfig, "sshHost" | "sshUser" | "rdsHost" | "localPort" | "remotePort">,
  keyPath: string,
  knownHostsPath: string,
): string[] {
  return [
    "-N",
    "-T",
    "-i", keyPath,
    "-o", "BatchMode=yes",
    "-o", "IdentitiesOnly=yes",
    "-o", "StrictHostKeyChecking=yes",
    "-o", `UserKnownHostsFile=${knownHostsPath}`,
    "-o", "ExitOnForwardFailure=yes",
    "-o", "ServerAliveInterval=15",
    "-o", "ServerAliveCountMax=3",
    "-o", "ConnectTimeout=10",
    "-L", `127.0.0.1:${config.localPort}:${config.rdsHost}:${config.remotePort}`,
    `${config.sshUser}@${config.sshHost}`,
  ];
}

export async function waitForLocalPort(
  port: number,
  isProcessAlive: () => boolean,
  timeoutMs = 15_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!isProcessAlive()) {
      throw new Error("RDS SSH tunnel exited before becoming ready");
    }
    const reachable = await new Promise<boolean>((resolve) => {
      const socket = createConnection({ host: "127.0.0.1", port });
      const done = (ok: boolean) => {
        socket.removeAllListeners();
        socket.destroy();
        resolve(ok);
      };
      socket.setTimeout(500);
      socket.once("connect", () => done(true));
      socket.once("timeout", () => done(false));
      socket.once("error", () => done(false));
    });
    if (reachable) return;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error("Timed out waiting for RDS SSH tunnel port");
}

export function createTunnelFiles(config: Pick<RdsSshTunnelConfig, "sshHost" | "privateKey" | "hostPublicKey">) {
  const dir = mkdtempSync(join(tmpdir(), "rio-ssh-"));
  chmodSync(dir, 0o700);
  const keyPath = join(dir, "id_key");
  const knownHostsPath = join(dir, "known_hosts");
  writeFileSync(keyPath, config.privateKey, { mode: 0o600, encoding: "utf8" });
  chmodSync(keyPath, 0o600);
  writeFileSync(knownHostsPath, `${config.sshHost} ${config.hostPublicKey}\n`, { mode: 0o600, encoding: "utf8" });
  chmodSync(knownHostsPath, 0o600);
  return {
    dir,
    keyPath,
    knownHostsPath,
    cleanup: () => {
      try {
        rmSync(dir, { recursive: true, force: true });
      } catch {
        // Best-effort cleanup of temporary key directory.
      }
    },
  };
}

export type ActiveRdsSshTunnel = {
  close: () => Promise<void>;
};

function resolveSshBinary() {
  return existsSync("/usr/bin/ssh") ? "/usr/bin/ssh" : "ssh";
}

export async function startRdsSshTunnel(
  config: RdsSshTunnelConfig,
  onFatalLoss: () => void,
): Promise<ActiveRdsSshTunnel> {
  const files = createTunnelFiles(config);
  const args = buildSshArgs(config, files.keyPath, files.knownHostsPath);
  const sshBinary = resolveSshBinary();

  let child: ChildProcess | undefined;
  let stopping = false;
  let reconnecting = false;

  const spawnTunnel = () => {
    const proc = spawn(sshBinary, args, {
      stdio: ["ignore", "ignore", "pipe"],
    });
    proc.stderr?.on("data", () => {
      // Drain stderr without logging raw SSH details that could include hostnames or paths.
    });
    return proc;
  };

  const launchAndWait = async () => {
    if (stopping) throw new Error("RDS SSH tunnel exited before becoming ready");
    const proc = spawnTunnel();
    child = proc;
    let exited = false;
    let spawnFailed = false;
    proc.once("exit", () => {
      exited = true;
    });
    proc.once("error", () => {
      exited = true;
      spawnFailed = true;
    });
    try {
      await waitForLocalPort(config.localPort, () => !exited && !stopping);
    } catch (error) {
      if (spawnFailed) throw new Error("RDS SSH client unavailable");
      throw error;
    }
    if (stopping) {
      try {
        proc.kill("SIGTERM");
      } catch {
        // Ignore if already exited.
      }
      throw new Error("RDS SSH tunnel exited before becoming ready");
    }
    return proc;
  };

  const attachReconnectHandler = (proc: ChildProcess) => {
    proc.once("exit", () => {
      if (stopping || reconnecting) return;
      reconnecting = true;
      void (async () => {
        for (let attempt = 1; attempt <= 3 && !stopping; attempt++) {
          await new Promise((resolve) => setTimeout(resolve, 1000 * attempt));
          if (stopping) return;
          try {
            const next = await launchAndWait();
            reconnecting = false;
            attachReconnectHandler(next);
            return;
          } catch {
            // Retry up to 3 times before failing closed.
          }
        }
        if (!stopping) {
          console.error("RIO registration startup: RDS SSH tunnel connection lost");
          onFatalLoss();
        }
      })();
    });
  };

  try {
    const initial = await launchAndWait();
    attachReconnectHandler(initial);
  } catch (error) {
    try {
      child?.kill("SIGKILL");
    } catch {
      // Process may already have exited.
    }
    files.cleanup();
    throw error;
  }

  return {
    close: async () => {
      stopping = true;
      const active = child;
      if (active && active.exitCode === null && !active.killed) {
        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => {
            try {
              active.kill("SIGKILL");
            } catch {
              // Ignore if already exited.
            }
            resolve();
          }, 2000);
          active.once("exit", () => {
            clearTimeout(timer);
            resolve();
          });
          try {
            active.kill("SIGTERM");
          } catch {
            clearTimeout(timer);
            resolve();
          }
        });
      }
      files.cleanup();
    },
  };
}
