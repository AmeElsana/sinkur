import { homedir, platform } from "node:os";
import { dirname, join, posix, win32 } from "node:path";
import { fileURLToPath } from "node:url";

/** Same rules as the API's data-dir.ts, so the launcher and the API agree on where data lives. */
export function appDataDir(env: NodeJS.ProcessEnv = process.env, os: NodeJS.Platform = platform(), home = homedir()) {
  if (env.SINKUR_DATA_DIR) return env.SINKUR_DATA_DIR;
  if (os === "win32") return win32.join(env.APPDATA ?? win32.join(home, "AppData", "Roaming"), "Sinkur");
  if (os === "darwin") return posix.join(home, "Library", "Application Support", "Sinkur");
  return posix.join(env.XDG_DATA_HOME ?? posix.join(home, ".local", "share"), "sinkur");
}

export type Layout = {
  dataDir: string;
  pgDir: string;
  logsDir: string;
  backupsDir: string;
  configFile: string;
  secretFile: string;
  lockFile: string;
};

export function layout(dataDir = appDataDir()): Layout {
  return {
    dataDir,
    pgDir: join(dataDir, "postgres"),
    logsDir: join(dataDir, "logs"),
    backupsDir: join(dataDir, "backups"),
    configFile: join(dataDir, "config.json"),
    secretFile: join(dataDir, "db-secret"),
    lockFile: join(dataDir, "sinkur.lock"),
  };
}

/** The checkout or installed version this launcher belongs to (the folder holding apps/ and packages/). */
export const appRoot = () => join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
