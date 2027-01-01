import { createHash, createPublicKey, verify } from "node:crypto";
import { existsSync } from "node:fs";
import { cp, lstat, mkdir, readFile, readdir, readlink, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

/**
 * Installed layout:
 *   <root>/current.json           {"version":"0.8.0","previous":"0.7.0"}
 *   <root>/versions/<version>/    one complete copy per version (apps/, packages/, node_modules/, release.json)
 *
 * A release folder carries release.json: {"version", "files": {"path": "sha256:<hex>" | "link:<relative target>"}, "signature"?}.
 * The signature is an Ed25519 signature over the canonical JSON of {version, files}, checked against
 * SINKUR_RELEASE_PUBLIC_KEY (or the key built into the installed copy). Unsigned releases are refused unless allowed.
 *
 * Migrations are additive and backward-compatible, so rolling back means pointing at the previous version;
 * the data stays as it is. A backup is still taken before every update.
 */
export type Release = { version: string; files: Record<string, string>; signature?: string };
export type Pointer = { version: string; previous: string | null };

const VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

export async function sha256File(path: string) {
  return createHash("sha256").update(await readFile(path)).digest("hex");
}

/** Files and symlinks under dir (symlinks are not followed: pnpm's node_modules is built from relative links). */
async function walk(dir: string, base = dir): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isSymbolicLink() || e.isFile()) out.push(relative(base, p).split(sep).join("/"));
    else if (e.isDirectory()) out.push(...(await walk(p, base)));
  }
  return out;
}

/** "sha256:<hex>" for a file, "link:<target>" for a symlink. Links must be relative and stay inside the release. */
async function entryDigest(root: string, rel: string): Promise<string> {
  const p = join(root, rel);
  if ((await lstat(p)).isSymbolicLink()) {
    const target = (await readlink(p)).split(sep).join("/");
    if (isAbsolute(target) || !resolve(dirname(p), target).startsWith(resolve(root) + sep)) throw new Error(`Link points outside the release: ${rel}`);
    return `link:${target}`;
  }
  return `sha256:${await sha256File(p)}`;
}

export const canonical = (r: Pick<Release, "version" | "files">) =>
  JSON.stringify({ version: r.version, files: Object.fromEntries(Object.entries(r.files).sort(([a], [b]) => (a < b ? -1 : 1))) });

/** Builds release.json for a folder (used by the packaging script). */
export async function describeRelease(dir: string, version: string): Promise<Release> {
  const files: Record<string, string> = {};
  for (const f of (await walk(dir)).sort()) if (f !== "release.json") files[f] = await entryDigest(dir, f);
  return { version, files };
}

export type VerifyResult = { ok: true; release: Release; signed: boolean } | { ok: false; error: string };

export async function verifyRelease(dir: string, opts: { publicKey?: string | null; allowUnsigned?: boolean } = {}): Promise<VerifyResult> {
  const file = join(dir, "release.json");
  if (!existsSync(file)) return { ok: false, error: "This folder is not a Sinkur release (release.json is missing)." };
  let release: Release;
  try {
    release = JSON.parse(await readFile(file, "utf8")) as Release;
  } catch {
    return { ok: false, error: "release.json is not valid." };
  }
  if (!VERSION.test(release.version ?? "")) return { ok: false, error: "release.json has no valid version." };
  const listed = Object.keys(release.files ?? {});
  if (!listed.length) return { ok: false, error: "release.json lists no files." };
  for (const f of listed) {
    if (f.startsWith("/") || f.split("/").includes("..")) return { ok: false, error: `Unsafe path in release: ${f}` };
    const p = join(dir, f);
    if (!(await lstat(p).catch(() => null))) return { ok: false, error: `Missing file: ${f}` };
    let digest: string;
    try {
      digest = await entryDigest(dir, f);
    } catch (e) {
      return { ok: false, error: (e as Error).message };
    }
    if (digest !== release.files[f]) return { ok: false, error: `File does not match its checksum: ${f}` };
  }
  const extra = (await walk(dir)).filter((f) => f !== "release.json" && !(f in release.files));
  if (extra.length) return { ok: false, error: `Unlisted file in release: ${extra[0]}` };
  if (release.signature) {
    if (!opts.publicKey) return { ok: false, error: "The release is signed but no release key is configured to check it." };
    try {
      const key = createPublicKey(opts.publicKey);
      if (!verify(null, Buffer.from(canonical(release)), key, Buffer.from(release.signature, "base64"))) return { ok: false, error: "The release signature is not valid." };
    } catch {
      return { ok: false, error: "The release signature could not be checked." };
    }
    return { ok: true, release, signed: true };
  }
  if (!opts.allowUnsigned) return { ok: false, error: "The release is not signed. Only signed releases can be installed." };
  return { ok: true, release, signed: false };
}

export async function readPointer(root: string): Promise<Pointer | null> {
  const p = join(root, "current.json");
  if (!existsSync(p)) return null;
  return JSON.parse(await readFile(p, "utf8")) as Pointer;
}
export async function writePointer(root: string, ptr: Pointer) {
  const tmp = join(root, "current.json.tmp");
  await writeFile(tmp, JSON.stringify(ptr, null, 2) + "\n");
  await rename(tmp, join(root, "current.json"));
}

export type UpdateHooks = {
  backup: () => Promise<string | null>;
  stop: () => Promise<void>;
  /** Starts the given version and resolves once it reports healthy, or rejects. */
  startAndCheck: (version: string) => Promise<void>;
  log?: (m: string) => void;
};
export type UpdateOutcome = { status: "updated" | "rolled_back" | "already_installed"; version: string; previous: string | null; backup: string | null; error?: string };

/** Installs a verified release next to the current one, switches to it, and switches back if it does not come up healthy. */
export async function installUpdate(root: string, releaseDir: string, release: Release, hooks: UpdateHooks): Promise<UpdateOutcome> {
  const log = hooks.log ?? (() => undefined);
  const current = await readPointer(root);
  if (!current) throw new Error("This is not an installed copy of Sinkur (current.json is missing).");
  if (current.version === release.version) return { status: "already_installed", version: release.version, previous: current.previous, backup: null };
  const target = join(root, "versions", release.version);
  if (!existsSync(target)) {
    const staging = `${target}.staging`;
    await rm(staging, { recursive: true, force: true });
    await mkdir(join(root, "versions"), { recursive: true });
    await cp(releaseDir, staging, { recursive: true, verbatimSymlinks: true });
    await rename(staging, target);
  }
  log("Backing up before the update…");
  const backup = await hooks.backup();
  log("Stopping the running version…");
  await hooks.stop();
  await writePointer(root, { version: release.version, previous: current.version });
  try {
    log(`Starting ${release.version}…`);
    await hooks.startAndCheck(release.version);
    return { status: "updated", version: release.version, previous: current.version, backup };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    log(`${release.version} did not start (${error}); going back to ${current.version}…`);
    await hooks.stop().catch(() => undefined);
    await writePointer(root, current);
    await hooks.startAndCheck(current.version);
    return { status: "rolled_back", version: current.version, previous: current.previous, backup, error };
  }
}

/** Switches back to the previous version. */
export async function rollback(root: string, hooks: Pick<UpdateHooks, "stop" | "startAndCheck">) {
  const current = await readPointer(root);
  if (!current?.previous) throw new Error("There is no earlier version to go back to.");
  if (!existsSync(join(root, "versions", current.previous))) throw new Error(`Version ${current.previous} is no longer on this computer.`);
  await hooks.stop();
  await writePointer(root, { version: current.previous, previous: current.version });
  await hooks.startAndCheck(current.previous);
  return current.previous;
}

/** Removes old versions, keeping the current and previous ones. */
export async function pruneVersions(root: string) {
  const ptr = await readPointer(root);
  if (!ptr) return [];
  const keep = new Set([ptr.version, ptr.previous].filter(Boolean) as string[]);
  const removed: string[] = [];
  for (const v of await readdir(join(root, "versions")).catch(() => [] as string[])) {
    if (keep.has(v) || !(await stat(join(root, "versions", v))).isDirectory()) continue;
    await rm(join(root, "versions", v), { recursive: true, force: true });
    removed.push(v);
  }
  return removed;
}
