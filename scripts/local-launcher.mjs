/**
 * Portable start from a source folder (Start-Sinkur.cmd / Start-Sinkur.command / start-sinkur.sh).
 * Those scripts prepare a private Node runtime and pnpm; this script installs dependencies and builds the
 * web app when the sources changed, then hands over to the Sinkur launcher (apps/launcher), which runs the
 * database, API and web app, takes daily backups and keeps everything on 127.0.0.1.
 * Data folders created by the earlier version of this script are adopted as they are.
 */
import { spawn } from "node:child_process";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
if (!process.env.SINKUR_DATA_DIR) throw new Error("Open Sinkur using the Start-Sinkur launcher.");
const pnpm = process.argv[2];
if (!pnpm || !existsSync(pnpm)) throw new Error("Package installer missing; run the launcher again.");
const env = { ...process.env, NEXT_TELEMETRY_DISABLED: "1" };
delete env.PORT;

function run(cwd, args) {
  return new Promise((ok, fail) => {
    const p = spawn(process.execPath, args, { cwd, env, stdio: "inherit", windowsHide: true });
    p.on("error", fail);
    p.on("exit", (code) => (code === 0 ? ok() : fail(new Error(`Setup command failed (exit ${code}).`))));
  });
}

async function sourceHash() {
  const hash = createHash("sha256");
  async function walk(dir) {
    for (const ent of (await readdir(dir, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
      if (["node_modules", ".next", ".git", "dist", "test-results", "playwright-report", "e2e", "test"].includes(ent.name)) continue;
      const p = join(dir, ent.name);
      if (ent.isDirectory()) await walk(p);
      else if (ent.isFile() && /\.(tsx?|mjs|css|json|yaml|sql)$/.test(ent.name)) {
        hash.update(p.slice(root.length));
        hash.update(await readFile(p));
      }
    }
  }
  for (const d of ["apps", "packages"]) await walk(join(root, d));
  hash.update(await readFile(join(root, "pnpm-lock.yaml")));
  return hash.digest("hex");
}

try {
  console.log("Preparing Sinkur. The first launch may take a few minutes.");
  const lockHash = createHash("sha256").update(await readFile(join(root, "pnpm-lock.yaml"))).digest("hex");
  const stamp = join(root, ".sinkur-install");
  let installed = "";
  try { installed = await readFile(stamp, "utf8"); } catch {}
  if (installed !== lockHash || !existsSync(join(root, "apps", "launcher", "node_modules", "embedded-postgres"))) {
    await run(root, [pnpm, "install", "--frozen-lockfile", "--store-dir", join(process.env.SINKUR_DATA_DIR, "pnpm-store")]);
    await writeFile(stamp, lockHash);
  }
  const buildStamp = join(root, ".sinkur-build");
  const source = await sourceHash();
  let previous = "";
  try { previous = await readFile(buildStamp, "utf8"); } catch {}
  if (previous !== source || !existsSync(join(root, "apps/web/.next/BUILD_ID"))) {
    console.log("Building the local dashboard...");
    await run(join(root, "apps/web"), [join(root, "apps/web/node_modules/next/dist/bin/next"), "build"]);
    await writeFile(buildStamp, source);
  }
  const args = [join(root, "apps/launcher/bin/sinkur.mjs"), "start"];
  if (process.env.SINKUR_NO_BROWSER !== "1") args.push("--open");
  const launcher = spawn(process.execPath, args, { cwd: root, env, stdio: "inherit", windowsHide: true });
  // Windows already sends Ctrl+C to the child sharing this console. Forwarding
  // it with kill() would terminate the launcher before it can stop PostgreSQL.
  for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => {
    if (process.platform !== "win32") launcher.kill(sig);
  });
  launcher.on("exit", (code) => { process.exitCode = code ?? 1; });
} catch (error) {
  console.error("Sinkur setup error:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
