import { homedir, platform } from "node:os";
import { join } from "node:path";

/** Where Sinkur keeps data outside the database: credentials and backups. Never inside the repository. */
export function appDataDir() {
  if (process.env.SINKUR_DATA_DIR) return process.env.SINKUR_DATA_DIR;
  const home = homedir();
  if (platform() === "win32") return join(process.env.APPDATA ?? join(home, "AppData", "Roaming"), "Sinkur");
  if (platform() === "darwin") return join(home, "Library", "Application Support", "Sinkur");
  return join(process.env.XDG_DATA_HOME ?? join(home, ".local", "share"), "sinkur");
}

export const backupDir = () => process.env.SINKUR_BACKUP_DIR ?? join(appDataDir(), "backups");
