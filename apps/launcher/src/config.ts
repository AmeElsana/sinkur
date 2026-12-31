import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import type { Layout } from "./paths.js";

export type Config = {
  version: 1;
  tenantId: string | null;
  ports: { web: number; api: number; pg: number };
  /** Other computers on the network may connect. Off unless the owner turns it on. */
  lan: boolean;
  backups: { automatic: boolean; keep: number };
};

export const DEFAULT_CONFIG: Config = {
  version: 1,
  tenantId: null,
  ports: { web: 4300, api: 4310, pg: 4320 },
  lan: false,
  backups: { automatic: true, keep: 14 },
};

export async function loadConfig(l: Layout): Promise<Config> {
  if (!existsSync(l.configFile)) return structuredClone(DEFAULT_CONFIG);
  const raw = JSON.parse(await readFile(l.configFile, "utf8")) as Partial<Config>;
  return { ...structuredClone(DEFAULT_CONFIG), ...raw, ports: { ...DEFAULT_CONFIG.ports, ...raw.ports }, backups: { ...DEFAULT_CONFIG.backups, ...raw.backups } };
}

/** Written to a temporary file and renamed, so a crash never leaves a half-written config. */
export async function saveConfig(l: Layout, c: Config) {
  await mkdir(l.dataDir, { recursive: true, mode: 0o700 });
  const tmp = `${l.configFile}.tmp`;
  await writeFile(tmp, JSON.stringify(c, null, 2) + "\n", { mode: 0o600 });
  await rename(tmp, l.configFile);
}

/** The database password is generated on first run and kept only in the data folder, readable by this user. */
export async function databaseSecret(l: Layout): Promise<string> {
  if (existsSync(l.secretFile)) return (await readFile(l.secretFile, "utf8")).trim();
  await mkdir(l.dataDir, { recursive: true, mode: 0o700 });
  // Data folders made by the earlier portable launcher keep their password under this name.
  const legacy = `${l.dataDir}/database-password`;
  const secret = existsSync(legacy) ? (await readFile(legacy, "utf8")).trim() : randomBytes(24).toString("base64url");
  await writeFile(l.secretFile, secret + "\n", { mode: 0o600 });
  await chmod(l.secretFile, 0o600).catch(() => undefined);
  return secret;
}

export const databaseUrl = (c: Config, secret: string) => `postgresql://sinkur:${encodeURIComponent(secret)}@127.0.0.1:${c.ports.pg}/sinkur`;
