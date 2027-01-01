import { spawn, type ChildProcess } from "node:child_process";
import { createWriteStream, existsSync, type WriteStream } from "node:fs";
import { get } from "node:http";

// Windows terminates a process immediately on SIGTERM. Ask the launcher to run
// its shutdown handler instead, with a request specific to this startup.
export function windowsStopFile(lockFile: string, lock: { pid: number; startedAt: string }) {
  return `${lockFile}.${lock.pid}.${Date.parse(lock.startedAt)}.stop`;
}

export function watchWindowsStop(file: string, shutdown: () => void) {
  const timer = setInterval(() => {
    if (!existsSync(file)) return;
    clearInterval(timer);
    shutdown();
  }, 500);
  return timer.unref();
}

export type ChildSpec = { name: string; command: string; args: string[]; cwd: string; env: NodeJS.ProcessEnv; logFile: string };

/** Next delay after a crash: doubles from 1 s up to 30 s, and resets once the process has stayed up a minute. */
export function nextDelay(previousMs: number, upForMs: number) {
  if (upForMs >= 60_000) return 1_000;
  return Math.min(Math.max(previousMs * 2, 1_000), 30_000);
}

/** Keeps one child process running, restarting it with backoff when it exits unexpectedly. */
export class Supervised {
  private child: ChildProcess | null = null;
  private log: WriteStream;
  private stopping = false;
  private delay = 0;
  private startedAt = 0;
  private timer: NodeJS.Timeout | null = null;
  restarts = 0;

  constructor(private spec: ChildSpec, private onEvent: (msg: string) => void = () => undefined) {
    this.log = createWriteStream(spec.logFile, { flags: "a", mode: 0o600 });
  }

  start() {
    this.stopping = false;
    this.startedAt = Date.now();
    const child = spawn(this.spec.command, this.spec.args, { cwd: this.spec.cwd, env: this.spec.env, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    this.child = child;
    child.stdout?.pipe(this.log, { end: false });
    child.stderr?.pipe(this.log, { end: false });
    child.on("exit", (code, signal) => {
      this.child = null;
      if (this.stopping) return;
      this.delay = nextDelay(this.delay, Date.now() - this.startedAt);
      this.restarts++;
      this.onEvent(`${this.spec.name} stopped (${signal ?? code}); restarting in ${Math.round(this.delay / 1000)} s`);
      this.timer = setTimeout(() => this.start(), this.delay);
    });
  }

  get running() {
    return this.child !== null && this.child.exitCode === null;
  }

  /** Asks the process to stop, then forces it after a grace period. */
  async stop(graceMs = 10_000) {
    this.stopping = true;
    if (this.timer) clearTimeout(this.timer);
    const child = this.child;
    if (!child || child.exitCode !== null) return;
    const exited = new Promise<void>((resolve) => child.once("exit", () => resolve()));
    child.kill("SIGTERM");
    const force = setTimeout(() => child.kill("SIGKILL"), graceMs);
    await exited;
    clearTimeout(force);
  }
}

export async function waitForHttp(url: string, timeoutMs: number, isOk: (status: number) => boolean = (s) => s < 500, bail?: () => string | null) {
  const until = Date.now() + timeoutMs;
  let last = "";
  while (Date.now() < until) {
    const reason = bail?.();
    if (reason) throw new Error(reason);
    try {
      // These are loopback probes. A one-shot socket lets the short-lived
      // Windows status command exit without leaving fetch handles open.
      const status = await new Promise<number>((resolve, reject) => {
        get(url, { agent: false, signal: AbortSignal.timeout(3_000) }, (res) => {
          res.once("error", reject);
          res.once("end", () => resolve(res.statusCode ?? 500));
          res.resume();
        }).once("error", reject);
      });
      if (isOk(status)) return true;
      last = `HTTP ${status}`;
    } catch (e) {
      last = e instanceof Error ? e.message : String(e);
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`${url} did not become ready within ${Math.round(timeoutMs / 1000)} s (${last})`);
}
