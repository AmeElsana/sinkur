import { spawn, spawnSync } from "node:child_process";
import { existsSync, openSync, readFileSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { platform } from "node:os";
import postgres from "postgres";
import { runMigrations } from "@sinkur/db/migrate";
import { databaseSecret, databaseUrl, loadConfig, saveConfig, type Config } from "./config.js";
import { appRoot, layout, type Layout } from "./paths.js";
import { ensureTenant, startPostgres } from "./postgres.js";
import { serviceFileBytes, servicePlan } from "./service.js";
import { PASS, SETTINGS, parseBuildEnv } from "./env.js";
import { Supervised, waitForHttp, watchWindowsStop, windowsStopFile } from "./supervisor.js";
import { installUpdate, pruneVersions, rollback, verifyRelease } from "./update.js";

const VERSION = (JSON.parse(readFileSync(join(appRoot(), "apps", "launcher", "package.json"), "utf8")) as { version: string }).version;
type Lock = { pid: number; url: string; version: string; startedAt: string };
const say = (m: string) => console.log(m);

function alive(pid: number) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}
async function readLock(l: Layout): Promise<Lock | null> {
  if (!existsSync(l.lockFile)) return null;
  try {
    const lock = JSON.parse(await readFile(l.lockFile, "utf8")) as Lock;
    return alive(lock.pid) ? lock : null;
  } catch {
    return null;
  }
}

function baseEnv(): NodeJS.ProcessEnv {
  const buildEnvFile = join(appRoot(), "apps", "launcher", "build.env");
  const shipped = existsSync(buildEnvFile) ? parseBuildEnv(readFileSync(buildEnvFile, "utf8")) : {};
  const fromCaller = Object.fromEntries([...PASS, ...SETTINGS].filter((k) => process.env[k] !== undefined).map((k) => [k, process.env[k]]));
  // Values set on this computer win over the shipped defaults.
  return { ...shipped, ...fromCaller };
}

const webBuilt = () => existsSync(join(appRoot(), "apps", "web", ".next", "BUILD_ID"));

function openBrowser(url: string) {
  const os = platform();
  const [cmd, args] = os === "darwin" ? ["open", [url]] : os === "win32" ? ["cmd", ["/c", "start", "", url]] : ["xdg-open", [url]];
  spawn(cmd as string, args as string[], { detached: true, stdio: "ignore" }).on("error", () => say(`Open ${url} in your browser.`)).unref();
}

async function lanFromDb(url: string, tenantId: string) {
  const db = postgres(url, { max: 1, onnotice: () => undefined });
  try {
    const [row] = await db`select lan_enabled from security_settings where tenant_id = ${tenantId}`.catch(() => []);
    return Boolean((row as { lan_enabled?: boolean } | undefined)?.lan_enabled);
  } finally {
    await db.end();
  }
}

async function automaticBackup(url: string, tenantId: string, l: Layout, c: Config) {
  const { readdir, stat } = await import("node:fs/promises");
  const names = (await readdir(l.backupsDir).catch(() => [] as string[])).filter((n) => n.includes(tenantId) && n.endsWith("-automatic.sinkurbackup")).sort();
  const latest = names.at(-1);
  if (latest && Date.now() - (await stat(join(l.backupsDir, latest))).mtimeMs < 23 * 3600_000) return null;
  const { createDb } = await import("@sinkur/db");
  const { createBackup } = await import("../../api/src/lib/backup.js");
  const db = createDb(url);
  try {
    const r = await createBackup(db, tenantId, { label: "automatic", dir: l.backupsDir });
    for (const old of [...names, r.fileName].slice(0, -c.backups.keep)) await rm(join(l.backupsDir, old), { force: true });
    return r.fileName;
  } finally {
    await (db as unknown as { $client: { end: () => Promise<void> } }).$client.end();
  }
}

async function start(l: Layout, opts: { open: boolean }) {
  if (platform() !== "win32" && process.getuid?.() === 0) throw new Error("Run Sinkur as your regular user, not as root or administrator.");
  const running = await readLock(l);
  if (running) {
    say(`Sinkur is already running at ${running.url}`);
    if (opts.open) openBrowser(running.url);
    return;
  }
  if (!webBuilt()) throw new Error("The web app has not been built. Run: pnpm --filter @sinkur/web build");
  await mkdir(l.logsDir, { recursive: true, mode: 0o700 });
  await mkdir(l.backupsDir, { recursive: true, mode: 0o700 });
  const c = await loadConfig(l);
  const secret = await databaseSecret(l);
  say("Starting the database…");
  const pg = await startPostgres(l, c, secret);
  const url = databaseUrl(c, secret);
  const applied = await runMigrations(url);
  c.tenantId = await ensureTenant(url, c.tenantId);
  await saveConfig(l, c);
  const lan = c.lan || (await lanFromDb(url, c.tenantId));
  const webUrl = `http://localhost:${c.ports.web}`;
  const root = appRoot();
  const env = { ...baseEnv(), NODE_ENV: "production", NEXT_TELEMETRY_DISABLED: "1", SINKUR_DATA_DIR: l.dataDir, SINKUR_BACKUP_DIR: l.backupsDir, SINKUR_AUTH_MODE: "local", SINKUR_FIRST_RUN_WIZARD: "1", SINKUR_VERSION: VERSION };
  const events = (m: string) => say(`[${new Date().toISOString()}] ${m}`);
  const preview = !lan && process.env.SINKUR_VISIT_PREVIEW === "1";
  Object.assign(env, { SINKUR_VISIT_PREVIEW: preview ? "1" : "0" });
  const api = new Supervised({ name: "api", command: process.execPath, args: ["--import", "tsx", join(root, "apps", "api", "src", "main.ts")], cwd: join(root, "apps", "api"), env: { ...env, DATABASE_URL: url, API_PORT: String(c.ports.api), API_HOST: "127.0.0.1", WEB_ORIGIN: webUrl }, logFile: join(l.logsDir, "api.log") }, events);
  const web = new Supervised({ name: "web", command: process.execPath, args: [join(root, "apps", "web", "server.mjs")], cwd: join(root, "apps", "web"), env: { ...env, PORT: String(c.ports.web), API_URL: `http://127.0.0.1:${c.ports.api}`, DEV_TENANT_ID: c.tenantId, SINKUR_LAN: lan ? "1" : "0" }, logFile: join(l.logsDir, "web.log") }, events);
  let shuttingDown = false;
  let backupTimer: NodeJS.Timeout | null = null;
  let stopTimer: NodeJS.Timeout | null = null;
  const shutdown = async (code = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    if (backupTimer) clearInterval(backupTimer);
    if (stopTimer) clearInterval(stopTimer);
    say("Stopping Sinkur…");
    await web.stop();
    await api.stop();
    await pg.stop().catch(() => undefined);
    await rm(l.lockFile, { force: true });
    // Let the event loop drain (embedded-postgres runs its own exit hooks); force only if something hangs.
    process.exitCode = code;
    setTimeout(() => process.exit(code), 5_000).unref();
  };
  for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(sig, () => void shutdown(0));
  try {
    // A service that keeps crashing while starting will not recover by itself: give up early.
    const crashing = (svc: Supervised, name: string) => () => (svc.restarts >= 3 ? `the ${name} keeps stopping while starting` : null);
    api.start();
    await waitForHttp(`http://127.0.0.1:${c.ports.api}/health`, 60_000, (s) => s === 200, crashing(api, "background service"));
    web.start();
    await waitForHttp(`http://127.0.0.1:${c.ports.web}/login`, 90_000, (s) => s === 200, crashing(web, "web app"));
  } catch (e) {
    say(`Sinkur did not start: ${e instanceof Error ? e.message : e}. Logs are in ${l.logsDir}`);
    await shutdown(1);
    return;
  }
  const lock: Lock = { pid: process.pid, url: webUrl, version: VERSION, startedAt: new Date().toISOString() };
  await writeFile(l.lockFile, JSON.stringify(lock), { mode: 0o600 });
  if (platform() === "win32") stopTimer = watchWindowsStop(windowsStopFile(l.lockFile, lock), () => void shutdown(0));
  say(`Sinkur ${VERSION} is running at ${webUrl} (${applied} migrations${lan ? ", network access on" : ""}). Press Ctrl+C to stop.`);
  if (opts.open) openBrowser(webUrl);
  const tenantId = c.tenantId;
  const runBackup = () => {
    if (!c.backups.automatic) return;
    void automaticBackup(url, tenantId, l, c).then((f) => f && events(`Automatic backup saved: ${f}`)).catch((e) => events(`Automatic backup failed: ${e instanceof Error ? e.message : e}`));
  };
  runBackup();
  backupTimer = setInterval(runBackup, 3600_000);
}

async function startInBackground(l: Layout, entry: string, timeoutMs = 180_000) {
  const running = await readLock(l);
  if (running) return running;
  await mkdir(l.logsDir, { recursive: true, mode: 0o700 });
  const out = openSync(join(l.logsDir, "launcher.log"), "a");
  const child = spawn(process.execPath, [entry, "start"], { detached: true, stdio: ["ignore", out, out], env: process.env, windowsHide: true });
  let exited: number | null = null;
  child.on("exit", (code) => (exited = code ?? 1));
  child.unref();
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const lock = await readLock(l);
    if (lock) return lock;
    if (exited !== null) throw new Error(`Sinkur stopped while starting (exit ${exited}). See ${join(l.logsDir, "launcher.log")}`);
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Sinkur did not start within ${timeoutMs / 1000} s. See ${join(l.logsDir, "launcher.log")}`);
}

async function stop(l: Layout, timeoutMs = 60_000) {
  const lock = await readLock(l);
  if (!lock) return false;
  const request = platform() === "win32" ? windowsStopFile(l.lockFile, lock) : null;
  if (request) await writeFile(request, "", { flag: "wx", mode: 0o600 });
  else process.kill(lock.pid, "SIGTERM");
  try {
    const until = Date.now() + timeoutMs;
    while (Date.now() < until && alive(lock.pid)) await new Promise((r) => setTimeout(r, 300));
    if (alive(lock.pid)) throw new Error(`Sinkur (process ${lock.pid}) did not stop within ${timeoutMs / 1000} s.`);
    return true;
  } finally {
    if (request) await rm(request, { force: true });
  }
}

/** Runs fn with the database available: the running copy's, or a temporary one when Sinkur is stopped. */
async function withDatabase<T>(l: Layout, fn: (url: string, tenantId: string) => Promise<T>) {
  const c = await loadConfig(l);
  if (!c.tenantId) throw new Error("Sinkur has not been started on this computer yet.");
  const secret = await databaseSecret(l);
  const url = databaseUrl(c, secret);
  const running = await readLock(l);
  const pg = running ? null : await startPostgres(l, c, secret);
  try {
    return await fn(url, c.tenantId);
  } finally {
    await pg?.stop();
  }
}

async function main(argv: string[]) {
  const [cmd = "help", ...rest] = argv;
  const flag = (f: string) => rest.includes(f);
  const l = layout();
  const entry = process.argv[1]!;
  switch (cmd) {
    case "start":
      if (flag("--background")) {
        const lock = await startInBackground(l, entry);
        say(`Sinkur is running at ${lock.url}`);
        if (flag("--open")) openBrowser(lock.url);
        return;
      }
      return start(l, { open: flag("--open") });
    case "stop":
      say((await stop(l)) ? "Sinkur stopped." : "Sinkur is not running.");
      return;
    case "status": {
      const lock = await readLock(l);
      if (!lock) return say("Sinkur is not running.");
      const ok = await waitForHttp(`${lock.url.replace("localhost", "127.0.0.1")}/login`, 5_000, (s) => s === 200).catch(() => false);
      say(`Sinkur ${lock.version} is running at ${lock.url} since ${lock.startedAt} (${ok ? "responding" : "not responding"}). Data: ${l.dataDir}`);
      return;
    }
    case "pilot-check": {
      const lock = await readLock(l);
      if (!lock) throw new Error("Sinkur is offline.");
      const config = await loadConfig(l);
      const { listBackups, readBackup } = await import("../../api/src/lib/backup.js");
      if (!config.tenantId) throw new Error("Business setup incomplete.");
      const [latest] = await listBackups(config.tenantId, l.backupsDir);
      if (!latest) throw new Error("No business backup found. Run sinkur backup.");
      const { manifest } = await readBackup(join(l.backupsDir, latest.fileName));
      if (manifest.tenantId !== config.tenantId) throw new Error("Backup business mismatch.");
      const age = Date.now() - Date.parse(manifest.createdAt);
      if (!Number.isFinite(age) || age < 0 || age > 86400000) throw new Error("Check the backup timestamp. A backup from the last 24 hours is required.");
      await waitForHttp(lock.url.replace("localhost","127.0.0.1") + "/login", 5000, status => status === 200);
      const response = await fetch(`http://127.0.0.1:${config.ports.api}/health`, {
        signal: AbortSignal.timeout(5000), redirect: "error",
      });
      const health = await response.json() as {status?:string; db?:string};
      if (!response.ok || health.status !== "ok" || health.db !== "connected") {
        throw new Error("API or database health check failed.");
      }
      say(`Login, API and database responding. Backup verified for ${config.tenantId} from ${manifest.createdAt}.`);
      return;
    }
    case "export": {
      const destination = rest[0];
      if (!destination) throw new Error("Usage: sinkur export <new-file.json>");
      const snapshot = await withDatabase(l, async (url, tenantId) => {
        const client = postgres(url, { max: 1 });
        try {
          return await client.begin("isolation level repeatable read read only", async tx => {
            const records: Record<string, unknown> = {};
            for (const table of ["customers", "properties", "jobs", "job_scope_lines", "estimates",
              "estimate_versions", "digital_terms", "invoices", "invoice_lines", "bank_receipts", "payments", "payment_attempts"]) {
              records[table] = await tx`select * from ${tx(table)} where tenant_id = ${tenantId}`;
            }
            return { tenantId, exportedAt: new Date().toISOString(), records };
          });
        } finally {
          await client.end();
        }
      });
      await writeFile(destination, JSON.stringify(snapshot, null, 2), { flag: "wx", mode: 0o600 });
      say(`Business records saved to ${destination}`);
      return;
    }
    case "backup": {
      const { createDb } = await import("@sinkur/db");
      const { createBackup } = await import("../../api/src/lib/backup.js");
      const r = await withDatabase(l, async (url, tenantId) => {
        const db = createDb(url);
        try {
          return await createBackup(db, tenantId, { dir: l.backupsDir });
        } finally {
          await (db as unknown as { $client: { end: () => Promise<void> } }).$client.end();
        }
      });
      say(`Backup saved: ${r.path} (${r.rows} records)`);
      return;
    }
    case "restore": {
      const file = rest.find((a) => !a.startsWith("--"));
      if (!file || !existsSync(file)) throw new Error("Usage: sinkur restore <backup file> --yes");
      if (!flag("--yes")) throw new Error(`Restoring replaces this computer's Sinkur data with ${basename(file)}. Run again with --yes to continue.`);
      const c = await loadConfig(l);
      const { readBackup } = await import("../../api/src/lib/backup.js");
      const { manifest } = await readBackup(file);
      if (c.tenantId && c.tenantId !== manifest.tenantId && !flag("--import-business")) {
        throw new Error("Different business. For a migration to a fresh installation, use --import-business.");
      }
      const wasRunning = Boolean(await readLock(l));
      if (wasRunning) await stop(l);
      const { createDb } = await import("@sinkur/db");
      const { restoreBackup } = await import("../../api/src/lib/backup.js");
      try {
        const r = await withDatabase(l, async (url) => {
          const db = createDb(url);
          try {
            return await restoreBackup(db, file, { dir: l.backupsDir, expectTenantId: manifest.tenantId });
          } finally {
            await (db as unknown as { $client: { end: () => Promise<void> } }).$client.end();
          }
        });
        // A backup from another computer brings its own business id; point this install at it.
        c.tenantId = r.tenantId;
        await saveConfig(l, c);
        say(`Restored ${r.rows} records.${r.safetyBackup ? ` The previous data was saved as ${r.safetyBackup}.` : ""}${r.mailAccountsToReconnect ? ` Reconnect ${r.mailAccountsToReconnect} mailbox(es).` : ""}`);
      } finally {
        if (wasRunning) say(`Sinkur is running again at ${(await startInBackground(l, entry)).url}`);
      }
      return;
    }
    case "service": {
      const action = rest[0];
      const root = installRoot();
      const shim = root ? join(root, "sinkur.mjs") : entry;
      const plan = servicePlan(platform(), { nodePath: process.execPath, entry: shim, dataDir: l.dataDir, logDir: l.logsDir });
      if (action === "show") return say(`${plan.path}\n\n${plan.content}`);
      if (action === "install") {
        await mkdir(dirname(plan.path), { recursive: true });
        await writeFile(plan.path, serviceFileBytes(platform(), plan.content));
        for (const c of plan.enable) {
          const r = spawnSync(c[0]!, c.slice(1), { stdio: "inherit" });
          if (r.status !== 0) throw new Error(`"${c.join(" ")}" failed. The service file is at ${plan.path}; you can enable it by hand.`);
        }
        return say("Sinkur will now start in the background when you sign in.");
      }
      if (action === "uninstall") {
        for (const c of plan.disable) spawnSync(c[0]!, c.slice(1), { stdio: "inherit" });
        await rm(plan.path, { force: true });
        return say("Sinkur will no longer start by itself.");
      }
      throw new Error("Usage: sinkur service install|uninstall|show");
    }
    case "update":
    case "rollback": {
      const root = installRoot();
      if (!root) throw new Error("Updates apply to installed copies. This is a development checkout; use git instead.");
      const hooks = {
        stop: async () => void (await stop(l)),
        startAndCheck: async (version: string) => {
          const lock = await startInBackground(l, join(root, "versions", version, "apps", "launcher", "bin", "sinkur.mjs"));
          if (lock.version !== version) throw new Error(`expected ${version}, found ${lock.version} running`);
        },
      };
      if (cmd === "rollback") return say(`Now running ${await rollback(root, hooks)}.`);
      const dir = rest.find((a) => !a.startsWith("--"));
      if (!dir) throw new Error("Usage: sinkur update <release folder>");
      const v = await verifyRelease(dir, { publicKey: process.env.SINKUR_RELEASE_PUBLIC_KEY ?? builtInReleaseKey(), allowUnsigned: flag("--allow-unsigned") });
      if (!v.ok) throw new Error(v.error);
      const outcome = await installUpdate(root, dir, v.release, {
        ...hooks,
        backup: async () => {
          if (!(await readLock(l))) return null;
          const { createDb } = await import("@sinkur/db");
          const { createBackup } = await import("../../api/src/lib/backup.js");
          return withDatabase(l, async (url, tenantId) => {
            const db = createDb(url);
            try {
              return (await createBackup(db, tenantId, { label: "before-update", dir: l.backupsDir })).fileName;
            } finally {
              await (db as unknown as { $client: { end: () => Promise<void> } }).$client.end();
            }
          });
        },
        log: say,
      });
      if (outcome.status === "updated") await pruneVersions(root);
      say(outcome.status === "updated" ? `Updated to ${outcome.version}.` : outcome.status === "already_installed" ? `${outcome.version} is already installed.` : `The update did not start (${outcome.error}). Sinkur is back on ${outcome.version}; nothing was lost.`);
      if (outcome.status === "rolled_back") process.exitCode = 1;
      return;
    }
    case "version":
      return say(VERSION);
    default:
      say(`Sinkur ${VERSION}
  sinkur start [--background] [--open]   start Sinkur (its database, background service and web app)
  sinkur stop | status
  sinkur pilot-check                      check login and the latest business backup
  sinkur export <new-file.json>           export customer, job, estimate and billing records
  sinkur backup                           save a backup to ${l.backupsDir}
  sinkur restore <file> --yes             replace this computer's data with a backup
  sinkur service install|uninstall|show   start automatically when you sign in
  sinkur update <release folder>          install a signed release, going back automatically if it fails
  sinkur rollback                         go back to the previous version`);
  }
}

/** <root>/versions/<version>/ when installed by the packaging script; null in a development checkout. */
function installRoot() {
  const versionDir = appRoot();
  const root = dirname(dirname(versionDir));
  return basename(dirname(versionDir)) === "versions" && existsSync(join(root, "current.json")) ? root : null;
}

/** The release public key is provided at packaging time (release.pub next to the launcher); none in development. */
function builtInReleaseKey() {
  const p = join(appRoot(), "apps", "launcher", "release.pub");
  return existsSync(p) ? readFileSync(p, "utf8") : null;
}

main(process.argv.slice(2)).catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
