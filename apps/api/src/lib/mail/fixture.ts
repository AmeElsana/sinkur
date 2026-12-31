import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import type { MailAdapter } from "./types.js";
import { parseToken } from "./errors.js";

/**
 * Synthetic mailbox for tests and demos: `<SINKUR_MAIL_FIXTURE_DIR>/<address>/*.eml`.
 * Only enabled when SINKUR_ENABLE_FIXTURE_MAIL=1. Never reads real mail.
 */
export function fixtureAdapter(address: string, root = process.env.SINKUR_MAIL_FIXTURE_DIR ?? ""): MailAdapter {
  if (!root) throw new Error("fixture mail directory not configured");
  const dir = resolve(root, address.replace(/[^a-z0-9@._-]/gi, "_"));
  if (!dir.startsWith(resolve(root))) throw new Error("invalid fixture address");
  const files = async () => (await readdir(dir).catch(() => [] as string[])).filter((f) => f.endsWith(".eml")).sort();
  const dated = async () => Promise.all((await files()).map(async (f) => {
    const head = (await readFile(join(dir, f), "utf8")).split(/\r?\n\r?\n/)[0] ?? "";
    const m = /^date:\s*(.+)$/im.exec(head);
    const at = m ? Date.parse(m[1]!) : NaN;
    return { f, at: Number.isFinite(at) ? at : 0 };
  }));
  return {
    async address() { return address.toLowerCase(); },
    async startIncremental() { return JSON.stringify(await files()); },
    async listIncremental(token) {
      const seen = new Set(parseToken<string[]>(token, Array.isArray));
      const all = await files();
      return { ids: all.filter((f) => !seen.has(f)), cursor: null, token: JSON.stringify(all) };
    },
    async listWindow(from, to) {
      const ids = (await dated()).filter((x) => x.at >= from.getTime() && (!to || x.at < to.getTime())).sort((a, b) => b.at - a.at).map((x) => x.f);
      return { ids, cursor: null };
    },
    async fetchRaw(id) {
      if (!/^[\w.@-]+\.eml$/.test(id)) return null;
      try { return { raw: await readFile(join(dir, id)), folder: "INBOX" }; } catch { return null; }
    },
  };
}
