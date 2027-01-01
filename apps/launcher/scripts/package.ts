/**
 * Builds a Sinkur release folder, optionally signs it, and optionally installs it.
 *
 *   tsx apps/launcher/scripts/package.ts --out <dir> [--version 0.7.1] [--sign-key key.pem] [--public-key key.pub]
 *                                        [--install <root>] [--node <path to node binary to bundle>] [--build-env <file>]
 *
 * The release holds the app source (run through tsx, as in development), the production web build,
 * production dependencies only (installed offline from the local pnpm store), and release.json with a
 * digest of every file and link. Native installers for Windows and macOS wrap this folder; see
 * docs/deployment.md. Nothing here publishes anything.
 */
import { execFileSync } from "node:child_process";
import { createPrivateKey, sign } from "node:crypto";
import { existsSync } from "node:fs";
import { chmod, cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { canonical, describeRelease, writePointer } from "../src/update.js";

const repo = resolve(fileURLToPath(new URL("../../..", import.meta.url)));
const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const out = resolve(arg("--out") ?? join(repo, "dist", "release"));
const version = arg("--version") ?? (JSON.parse(await readFile(join(repo, "apps/launcher/package.json"), "utf8")) as { version: string }).version;
const stage = join(out, `sinkur-${version}`);

if (!existsSync(join(repo, "apps/web/.next/BUILD_ID"))) throw new Error("Build the web app first: pnpm --filter @sinkur/web build");

const skip = (src: string) => {
  const name = basename(src);
  if (["node_modules", ".turbo", "test", "e2e", "test-results", "cache", ".env"].includes(name)) return false;
  if (/\.test\.tsx?$/.test(name) || name.endsWith(".tsbuildinfo")) return false;
  return true;
};
const copy = (rel: string) => cp(join(repo, rel), join(stage, rel), { recursive: true, filter: skip, verbatimSymlinks: true });

console.log(`Staging ${stage}`);
await rm(stage, { recursive: true, force: true });
await mkdir(stage, { recursive: true });
for (const f of ["package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml", "tsconfig.base.json"]) await copy(f);
for (const f of ["package.json", "tsconfig.json", "src"]) await copy(`apps/api/${f}`);
for (const f of ["package.json", "server.mjs", ".next"]) await copy(`apps/web/${f}`);
// next.config.ts needs TypeScript at runtime and only loads the development .env; installed copies get their
// settings from the launcher, so they carry the same options as plain JavaScript.
await writeFile(join(stage, "apps/web/next.config.mjs"), "/** Installed copy: settings come from the launcher. Keep in step with next.config.ts. */\nexport default { transpilePackages: [] };\n");
if (existsSync(join(repo, "apps/web/public"))) await copy("apps/web/public");
for (const f of ["package.json", "tsconfig.json", "bin", "src"]) await copy(`apps/launcher/${f}`);
for (const p of ["db", "domain", "contracts"]) for (const f of ["package.json", "tsconfig.json", "src", "migrations"]) if (existsSync(join(repo, "packages", p, f))) await copy(`packages/${p}/${f}`);

// The version this release reports.
const launcherPkg = join(stage, "apps/launcher/package.json");
const pkg = JSON.parse(await readFile(launcherPkg, "utf8")) as { version: string };
pkg.version = version;
await writeFile(launcherPkg, JSON.stringify(pkg, null, 2) + "\n");
const buildEnv = arg("--build-env");
if (buildEnv) await cp(resolve(buildEnv), join(stage, "apps/launcher/build.env"));
const pub = arg("--public-key");
if (pub) await cp(resolve(pub), join(stage, "apps/launcher/release.pub"));

console.log("Installing production dependencies from the local store (offline)…");
execFileSync("pnpm", ["install", "--prod", "--frozen-lockfile", "--offline", "--config.node-linker=isolated"], { cwd: stage, stdio: "inherit" });

const node = arg("--node");
if (node) {
  await mkdir(join(stage, "runtime"), { recursive: true });
  await cp(resolve(node), join(stage, "runtime", basename(node)));
}

console.log("Writing release.json…");
const release = await describeRelease(stage, version);
const keyFile = arg("--sign-key");
const signed = keyFile ? { ...release, signature: sign(null, Buffer.from(canonical(release)), createPrivateKey(await readFile(resolve(keyFile)))).toString("base64") } : release;
await writeFile(join(stage, "release.json"), JSON.stringify(signed) + "\n");
console.log(`Release ${version}: ${Object.keys(release.files).length} entries${keyFile ? ", signed" : ", unsigned"} → ${stage}`);

const installTo = arg("--install");
if (installTo) {
  const root = resolve(installTo);
  if (existsSync(join(root, "current.json"))) throw new Error(`${root} already has an installation; use "sinkur update" instead.`);
  await mkdir(join(root, "versions"), { recursive: true });
  await cp(stage, join(root, "versions", version), { recursive: true, verbatimSymlinks: true });
  await writePointer(root, { version, previous: null });
  // The shim always runs the version current.json names, so services and shortcuts survive updates.
  await writeFile(
    join(root, "sinkur.mjs"),
    `#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const root = dirname(fileURLToPath(import.meta.url));
const { version } = JSON.parse(readFileSync(join(root, "current.json"), "utf8"));
process.argv[1] = join(root, "versions", version, "apps", "launcher", "bin", "sinkur.mjs");
await import(pathToFileURL(process.argv[1]).href);
`,
  );
  await chmod(join(root, "sinkur.mjs"), 0o755);
  // Windows: the installer puts its bundled node.exe on PATH for this shortcut.
  await writeFile(join(root, "sinkur.cmd"), `@echo off\r\nnode "%~dp0sinkur.mjs" %*\r\n`);
  console.log(`Installed ${version} at ${root}. Start with: node ${join(root, "sinkur.mjs")} start --open`);
}
