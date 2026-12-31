import { execFile } from "node:child_process";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { mkdir, readFile, rm, writeFile, chmod } from "node:fs/promises";
import { homedir, platform } from "node:os";
import { join } from "node:path";

/**
 * Stores OAuth refresh tokens and IMAP app passwords outside the database.
 *
 * - macOS: the login Keychain (`security`).
 * - Windows: a per-user file encrypted with DPAPI (`ConvertFrom-SecureString`), readable only by the same Windows user.
 * - Linux: the Secret Service (`secret-tool`) when available.
 * - Otherwise: an AES-256-GCM encrypted file whose key lives in a separate 0600 file in the user data directory.
 *   This protects against copying the database alone but not against an attacker with the user's files; it is
 *   reported as `encrypted_file` so the UI can say so.
 *
 * The database stores only an opaque reference (`credential_ref`). Secrets never reach logs or API responses.
 */
export interface CredentialStore {
  readonly kind: "keychain" | "dpapi" | "secret_service" | "encrypted_file" | "memory";
  get(ref: string): Promise<string | null>;
  set(ref: string, secret: string): Promise<void>;
  delete(ref: string): Promise<void>;
}

const SERVICE = "Sinkur";
const run = (cmd: string, args: string[], input?: string) =>
  new Promise<string>((resolve, reject) => {
    const child = execFile(cmd, args, { timeout: 15000, maxBuffer: 1024 * 1024, windowsHide: true }, (error, stdout) =>
      error ? reject(error) : resolve(stdout),
    );
    if (input !== undefined) {
      child.stdin?.end(input);
    }
  });
const safeRef = (ref: string) => {
  if (!/^[A-Za-z0-9:._-]{1,200}$/.test(ref)) throw new Error("invalid credential reference");
  return ref;
};

export class MemoryCredentialStore implements CredentialStore {
  readonly kind = "memory" as const;
  private values = new Map<string, string>();
  async get(ref: string) { return this.values.get(safeRef(ref)) ?? null; }
  async set(ref: string, secret: string) { this.values.set(safeRef(ref), secret); }
  async delete(ref: string) { this.values.delete(safeRef(ref)); }
}

class KeychainStore implements CredentialStore {
  readonly kind = "keychain" as const;
  async get(ref: string) {
    try { return (await run("security", ["find-generic-password", "-s", SERVICE, "-a", safeRef(ref), "-w"])).replace(/\n$/, ""); }
    catch { return null; }
  }
  async set(ref: string, secret: string) {
    // `security` has no stdin mode for -w; the value is briefly visible to same-user process listings only.
    await run("security", ["add-generic-password", "-U", "-s", SERVICE, "-a", safeRef(ref), "-w", secret]);
  }
  async delete(ref: string) {
    try { await run("security", ["delete-generic-password", "-s", SERVICE, "-a", safeRef(ref)]); } catch { /* already absent */ }
  }
}

class SecretServiceStore implements CredentialStore {
  readonly kind = "secret_service" as const;
  async get(ref: string) {
    try { const v = await run("secret-tool", ["lookup", "service", SERVICE, "account", safeRef(ref)]); return v || null; }
    catch { return null; }
  }
  async set(ref: string, secret: string) {
    await run("secret-tool", ["store", "--label", `${SERVICE} ${ref}`, "service", SERVICE, "account", safeRef(ref)], secret);
  }
  async delete(ref: string) {
    try { await run("secret-tool", ["clear", "service", SERVICE, "account", safeRef(ref)]); } catch { /* already absent */ }
  }
}

class DpapiStore implements CredentialStore {
  readonly kind = "dpapi" as const;
  constructor(private dir: string) {}
  private file(ref: string) { return join(this.dir, safeRef(ref).replace(/:/g, "_") + ".dpapi"); }
  async get(ref: string) {
    try {
      const blob = (await readFile(this.file(ref), "utf8")).trim();
      const script = "$s=[Console]::In.ReadToEnd().Trim()|ConvertTo-SecureString;[Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))";
      return (await run("powershell", ["-NoProfile", "-NonInteractive", "-Command", script], blob)).replace(/\r?\n$/, "");
    } catch { return null; }
  }
  async set(ref: string, secret: string) {
    await mkdir(this.dir, { recursive: true });
    const script = "[Console]::In.ReadToEnd()|ConvertTo-SecureString -AsPlainText -Force|ConvertFrom-SecureString";
    const blob = await run("powershell", ["-NoProfile", "-NonInteractive", "-Command", script], secret);
    await writeFile(this.file(ref), blob.trim(), { mode: 0o600 });
  }
  async delete(ref: string) { await rm(this.file(ref), { force: true }); }
}

export class EncryptedFileStore implements CredentialStore {
  readonly kind = "encrypted_file" as const;
  constructor(private dir: string) {}
  private async key() {
    const path = join(this.dir, "credential.key");
    try { return Buffer.from((await readFile(path, "utf8")).trim(), "base64"); }
    catch {
      await mkdir(this.dir, { recursive: true, mode: 0o700 });
      const key = randomBytes(32);
      await writeFile(path, key.toString("base64"), { mode: 0o600, flag: "wx" }).catch(async () => undefined);
      const stored = Buffer.from((await readFile(path, "utf8")).trim(), "base64");
      await chmod(path, 0o600).catch(() => undefined);
      return stored;
    }
  }
  private file(ref: string) { return join(this.dir, safeRef(ref).replace(/:/g, "_") + ".secret"); }
  async get(ref: string) {
    try {
      const raw = Buffer.from(await readFile(this.file(ref), "utf8"), "base64");
      const d = createDecipheriv("aes-256-gcm", await this.key(), raw.subarray(0, 12));
      d.setAuthTag(raw.subarray(12, 28));
      return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8");
    } catch { return null; }
  }
  async set(ref: string, secret: string) {
    const iv = randomBytes(12);
    const c = createCipheriv("aes-256-gcm", await this.key(), iv);
    const body = Buffer.concat([c.update(secret, "utf8"), c.final()]);
    await mkdir(this.dir, { recursive: true, mode: 0o700 });
    await writeFile(this.file(ref), Buffer.concat([iv, c.getAuthTag(), body]).toString("base64"), { mode: 0o600 });
  }
  async delete(ref: string) { await rm(this.file(ref), { force: true }); }
}

function dataDir() {
  if (process.env.SINKUR_DATA_DIR) return join(process.env.SINKUR_DATA_DIR, "credentials");
  const home = homedir();
  if (platform() === "win32") return join(process.env.APPDATA ?? join(home, "AppData", "Roaming"), "Sinkur", "credentials");
  if (platform() === "darwin") return join(home, "Library", "Application Support", "Sinkur", "credentials");
  return join(process.env.XDG_DATA_HOME ?? join(home, ".local", "share"), "sinkur", "credentials");
}

let cached: CredentialStore | null = null;

/** Chooses the strongest available OS store. `SINKUR_CREDENTIAL_STORE` forces memory|file for tests. */
export async function credentialStore(): Promise<CredentialStore> {
  if (cached) return cached;
  const forced = process.env.SINKUR_CREDENTIAL_STORE;
  if (forced === "memory") return (cached = new MemoryCredentialStore());
  if (forced === "file") return (cached = new EncryptedFileStore(dataDir()));
  if (platform() === "darwin") return (cached = new KeychainStore());
  if (platform() === "win32") return (cached = new DpapiStore(dataDir()));
  try {
    await run("secret-tool", ["--version"]);
    return (cached = new SecretServiceStore());
  } catch {
    return (cached = new EncryptedFileStore(dataDir()));
  }
}

export function setCredentialStoreForTests(store: CredentialStore | null) {
  cached = store;
}
