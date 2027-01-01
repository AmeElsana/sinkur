import { ImapFlow } from "imapflow";
import type { MailAdapter } from "./types.js";
import { ReauthRequiredError, parseToken } from "./errors.js";

type Conn = Pick<ImapFlow, "connect" | "logout" | "list" | "getMailboxLock" | "search" | "fetchOne" | "mailbox">;
const PAGE = 100;
const SKIP = /^(?:\[gmail\]\/)?(?:junk|spam|trash|deleted items|deleted messages|drafts|bin)$/i;

/** IMAP fallback for providers without an API. Reads INBOX and Sent only, read-only. */
export function imapAdapter(options: { host: string; port: number; user: string; password: string }, connect: () => Conn = () =>
  new ImapFlow({ host: options.host, port: options.port, secure: true, auth: { user: options.user, pass: options.password }, logger: false, connectionTimeout: 15000, socketTimeout: 60000 })): MailAdapter {
  let conn: Conn | null = null;
  let folders: string[] | null = null;
  async function client() {
    if (conn) return conn;
    const c = connect();
    try { await c.connect(); } catch (e) {
      const text = e instanceof Error ? e.message : "";
      if (/auth|login|credentials|password/i.test(text) || (e as { authenticationFailed?: boolean }).authenticationFailed) throw new ReauthRequiredError("The mail server rejected the saved password. Reconnect this account.");
      throw new Error("Could not reach the mail server.");
    }
    return (conn = c);
  }
  async function mailboxes() {
    if (folders) return folders;
    const list = await (await client()).list();
    const inbox = list.find((f) => f.specialUse === "\\Inbox" || f.path.toUpperCase() === "INBOX")?.path ?? "INBOX";
    const sent = list.find((f) => f.specialUse === "\\Sent")?.path;
    return (folders = [inbox, ...(sent ? [sent] : [])].filter((f) => !SKIP.test(f)));
  }
  async function inFolder<T>(folder: string, fn: (c: Conn, validity: string) => Promise<T>) {
    const c = await client();
    const lock = await c.getMailboxLock(folder, { readOnly: true });
    try { return await fn(c, String(c.mailbox ? c.mailbox.uidValidity : "0")); } finally { lock.release(); }
  }
  return {
    async address() { return options.user.toLowerCase(); },
    async startIncremental() {
      const map: Record<string, string> = {};
      for (const f of await mailboxes()) map[f] = await inFolder(f, async (c, v) => `${v}:${c.mailbox ? c.mailbox.uidNext : 1}`);
      return JSON.stringify(map);
    },
    async listIncremental(token) {
      const map = parseToken<Record<string, string>>(token, (v) => typeof v === "object" && v !== null && !Array.isArray(v));
      const ids: string[] = [];
      const next: Record<string, string> = {};
      for (const f of await mailboxes()) {
        await inFolder(f, async (c, v) => {
          const [knownValidity, uidNext] = (map[f] ?? `${v}:1`).split(":");
          const start = knownValidity === v ? Number(uidNext) : 1;
          const uids = (await c.search({ uid: `${start}:*` }, { uid: true })) || [];
          for (const u of uids) if (u >= start) ids.push(`${f}\u0000${v}\u0000${u}`);
          next[f] = `${v}:${Math.max(start, ...uids.map((u) => u + 1))}`;
        });
      }
      return { ids, cursor: null, token: JSON.stringify(next) };
    },
    async listWindow(from, to, cursor) {
      const state = cursor ? (JSON.parse(cursor) as { f: number; o: number }) : { f: 0, o: 0 };
      const list = await mailboxes();
      const folder = list[state.f];
      if (!folder) return { ids: [], cursor: null };
      const page = await inFolder(folder, async (c, v) => {
        const uids = ((await c.search({ since: from, ...(to ? { before: to } : {}) }, { uid: true })) || []).sort((a, b) => b - a);
        return { ids: uids.slice(state.o, state.o + PAGE).map((u) => `${folder}\u0000${v}\u0000${u}`), more: uids.length > state.o + PAGE };
      });
      const nextCursor = page.more ? { f: state.f, o: state.o + PAGE } : state.f + 1 < list.length ? { f: state.f + 1, o: 0 } : null;
      return { ids: page.ids, cursor: nextCursor ? JSON.stringify(nextCursor) : null };
    },
    async fetchRaw(id) {
      const [folder, validity, uid] = id.split("\u0000");
      if (!folder || !uid) return null;
      return inFolder(folder, async (c, v) => {
        if (v !== validity) return null;
        const m = await c.fetchOne(uid, { source: true, uid: true }, { uid: true });
        return m && m.source ? { raw: m.source, folder } : null;
      });
    },
    async close() {
      if (!conn) return;
      try { await conn.logout(); } catch { /* connection already closed */ }
      conn = null;
    },
  };
}
