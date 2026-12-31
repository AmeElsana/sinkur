import { and, asc, eq, isNull, lte, lt, or } from "drizzle-orm";
import { mailAccounts, type Db } from "@sinkur/db";
import { credentialStore } from "../credential-store.js";
import { ReauthRequiredError, type FetchLike } from "./errors.js";
import { refreshAccess, type OAuthProvider } from "./oauth.js";
import { gmailAdapter } from "./gmail.js";
import { graphAdapter } from "./graph.js";
import { imapAdapter } from "./imap.js";
import { fixtureAdapter } from "./fixture.js";
import { registerTokenInvalidator, syncAccount, type Account } from "./engine.js";
import type { MailAdapter } from "./types.js";

const tokens = new Map<string, { token: string; expiresAt: number }>();

export function fixtureMailEnabled() {
  return process.env.SINKUR_ENABLE_FIXTURE_MAIL === "1" && Boolean(process.env.SINKUR_MAIL_FIXTURE_DIR);
}

/** Access tokens live only in memory; refresh tokens and passwords come from the OS credential store. */
export async function adapterFor(account: Account, fetchImpl: FetchLike = fetch): Promise<MailAdapter> {
  if (account.provider === "fixture") {
    if (!fixtureMailEnabled()) throw new Error("Synthetic test mail is disabled.");
    return fixtureAdapter(account.address);
  }
  const store = await credentialStore();
  const secret = account.credentialRef ? await store.get(account.credentialRef) : null;
  if (!secret) throw new ReauthRequiredError("Saved sign-in not found on this computer. Reconnect this account.");
  if (account.provider === "imap") {
    return imapAdapter({ host: account.imapHost ?? "", port: account.imapPort ?? 993, user: account.address, password: secret });
  }
  const provider = account.provider as OAuthProvider;
  registerTokenInvalidator(account.id, () => tokens.delete(account.id));
  const token = async () => {
    const cached = tokens.get(account.id);
    if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;
    const current = (await store.get(account.credentialRef!)) ?? secret;
    const next = await refreshAccess(provider, current, fetchImpl);
    // Microsoft rotates refresh tokens; keep the newest one.
    if (next.refreshToken && next.refreshToken !== current) await store.set(account.credentialRef!, next.refreshToken);
    tokens.set(account.id, { token: next.accessToken, expiresAt: next.expiresAt });
    return next.accessToken;
  };
  return provider === "gmail" ? gmailAdapter(token, fetchImpl) : graphAdapter(token, fetchImpl);
}

export function forgetAccessToken(accountId: string) {
  tokens.delete(accountId);
}

let timer: NodeJS.Timeout | null = null;
let running = false;

/** Every 30 seconds, syncs accounts whose next run is due (default interval: five minutes). */
export function startMailScheduler(db: Db, log: (msg: string) => void = () => undefined) {
  if (timer || process.env.SINKUR_MAIL_SCHEDULER === "0") return () => undefined;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const due = await db.select({ id: mailAccounts.id }).from(mailAccounts)
        .where(and(eq(mailAccounts.status, "active"), lte(mailAccounts.nextSyncAt, new Date()), or(isNull(mailAccounts.leaseUntil), lt(mailAccounts.leaseUntil, new Date()))))
        .orderBy(asc(mailAccounts.nextSyncAt)).limit(5);
      for (const { id } of due) {
        const r = await syncAccount(db, id, (a) => adapterFor(a));
        if (r.status !== "busy") log(`mail sync ${id}: ${r.status} +${r.added} dup ${r.duplicates} skip ${r.skipped}`);
      }
    } catch {
      log("mail scheduler tick failed");
    } finally {
      running = false;
    }
  };
  timer = setInterval(() => void tick(), Number(process.env.SINKUR_MAIL_TICK_MS ?? 30_000));
  timer.unref();
  void tick();
  return () => { if (timer) clearInterval(timer); timer = null; };
}
