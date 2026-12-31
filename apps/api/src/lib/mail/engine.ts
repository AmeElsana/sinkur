import { and, eq, isNull, lt, or, sql } from "drizzle-orm";
import { mailAccounts, mailSyncRuns, type Db, type MailCheckpoint } from "@sinkur/db";
import { AccessTokenExpiredError, CheckpointExpiredError, RateLimitedError, ReauthRequiredError } from "./errors.js";
import { ingestRawMessage } from "./ingest.js";
import type { MailAdapter } from "./types.js";
import { mailboxMaxFile } from "../mailbox-analysis.js";

export type Account = typeof mailAccounts.$inferSelect;
export type AdapterFactory = (account: Account) => Promise<MailAdapter>;
export type SyncOutcome = { status: "succeeded" | "failed" | "rate_limited" | "needs_reauth" | "busy"; added: number; duplicates: number; skipped: number; error?: string; historyComplete?: boolean };

const DAY = 86_400_000;
export const ALL_HISTORY = 36_500;
/** Progressive history: the first week first, then a month, then a quarter, then (only if asked) everything. */
export const STAGES = [7, 30, 90, ALL_HISTORY] as const;
const LEASE_MS = 10 * 60_000;

export function nextStage(completed: number | undefined, targetDays: number) {
  const target = targetDays === 0 ? ALL_HISTORY : targetDays;
  return STAGES.find((s) => s > (completed ?? 0) && s <= target) ?? null;
}

export function windowFor(stage: number, startedAt: Date) {
  const index = STAGES.indexOf(stage as (typeof STAGES)[number]);
  const newer = index > 0 ? STAGES[index - 1]! : 0;
  const from = stage === ALL_HISTORY ? new Date(0) : new Date(startedAt.getTime() - stage * DAY);
  return { days: stage, from: from.toISOString(), to: new Date(startedAt.getTime() - newer * DAY).toISOString(), cursor: null };
}

export function backoffSeconds(intervalSeconds: number, failures: number) {
  return Math.min(intervalSeconds * 2 ** Math.max(0, failures - 1), 3600);
}

/** Retries an adapter call once with a fresh access token when the provider reports it expired. */
async function authed<T>(fn: () => Promise<T>, invalidate: () => void): Promise<T> {
  try { return await fn(); }
  catch (e) {
    if (!(e instanceof AccessTokenExpiredError)) throw e;
    invalidate();
    try { return await fn(); }
    catch (again) { throw again instanceof AccessTokenExpiredError ? new ReauthRequiredError() : again; }
  }
}

const tokenInvalidators = new Map<string, () => void>();
export function registerTokenInvalidator(accountId: string, fn: () => void) { tokenInvalidators.set(accountId, fn); }

async function claim(db: Db, accountId: string, tenantId?: string) {
  const [row] = await db.update(mailAccounts)
    .set({ leaseUntil: new Date(Date.now() + LEASE_MS), lastSyncAt: new Date(), updatedAt: new Date() })
    .where(and(eq(mailAccounts.id, accountId), tenantId ? eq(mailAccounts.tenantId, tenantId) : undefined, eq(mailAccounts.status, "active"), or(isNull(mailAccounts.leaseUntil), lt(mailAccounts.leaseUntil, new Date()))))
    .returning();
  return row ?? null;
}

/**
 * Syncs one account: new mail first, then the next slice of history. The checkpoint is saved after every page,
 * so an interrupted run (crash, restart, network loss) resumes where it stopped. The lease expires on its own
 * if the process dies, which is what makes restart recovery safe.
 */
export async function syncAccount(db: Db, accountId: string, adapterFor: AdapterFactory, options: { trigger?: "schedule" | "manual" | "connect"; budget?: number; tenantId?: string; now?: () => Date } = {}): Promise<SyncOutcome> {
  const account = await claim(db, accountId, options.tenantId);
  if (!account) return { status: "busy", added: 0, duplicates: 0, skipped: 0 };
  const now = options.now ?? (() => new Date());
  const [run] = await db.insert(mailSyncRuns).values({ tenantId: account.tenantId, accountId, trigger: options.trigger ?? "schedule", status: "running" }).returning();
  const stats = { added: 0, duplicates: 0, skipped: 0 };
  let budget = options.budget ?? Number(process.env.SINKUR_MAIL_BATCH ?? 300);
  let cp: MailCheckpoint = { ...account.checkpoint };
  let adapter: MailAdapter | null = null;
  const save = async () => {
    await db.update(mailAccounts).set({ checkpoint: cp, leaseUntil: new Date(Date.now() + LEASE_MS), updatedAt: new Date() }).where(eq(mailAccounts.id, accountId));
  };
  const invalidate = () => tokenInvalidators.get(accountId)?.();
  const take = async (ids: string[]) => {
    for (const id of ids) {
      const item = await authed(() => adapter!.fetchRaw(id), invalidate);
      if (!item || item.raw.length > mailboxMaxFile) { stats.skipped++; continue; }
      try {
        const r = await ingestRawMessage(db, { tenantId: account.tenantId, account: account.address, accountId, folder: item.folder, raw: item.raw });
        if (r.added) stats.added++; else stats.duplicates++;
      } catch { stats.skipped++; }
      budget--;
    }
  };
  try {
    adapter = await adapterFor(account);
    const a = adapter;
    if (!cp.startedAt || !cp.incremental) {
      const startedAt = cp.startedAt ? new Date(cp.startedAt) : now();
      cp = { ...cp, startedAt: startedAt.toISOString(), incremental: await authed(() => a.startIncremental(startedAt), invalidate), incrementalCursor: null };
      await save();
    }
    // 1. New mail since the last poll.
    for (let guard = 0; guard < 50 && budget > 0; guard++) {
      let page;
      try { page = await authed(() => a.listIncremental(cp.incremental!, cp.incrementalCursor ?? null), invalidate); }
      catch (e) {
        if (!(e instanceof CheckpointExpiredError)) throw e;
        // Token too old: take a fresh one and re-read the last week. Deduplication makes the overlap harmless.
        const recent = new Date(now().getTime() - 7 * DAY);
        cp = { ...cp, incremental: await authed(() => a.startIncremental(now()), invalidate), incrementalCursor: null };
        for (let cursor: string | null = null, i = 0; i < 50 && budget > 0; i++) {
          const w = await authed(() => a.listWindow(recent, null, cursor), invalidate);
          await take(w.ids);
          cursor = w.cursor;
          if (!cursor) break;
        }
        await save();
        break;
      }
      await take(page.ids);
      cp = { ...cp, incrementalCursor: page.cursor, incremental: page.token ?? cp.incremental };
      await save();
      if (!page.cursor) break;
    }
    // 2. Progressive history.
    while (budget > 0) {
      const stage = cp.window?.days ?? nextStage(cp.completedDays, account.historyTargetDays);
      if (!stage) break;
      const w = cp.window ?? windowFor(stage, new Date(cp.startedAt!));
      const page = await authed(() => a.listWindow(new Date(w.from), w.to ? new Date(w.to) : null, w.cursor), invalidate);
      await take(page.ids);
      cp = page.cursor ? { ...cp, window: { ...w, cursor: page.cursor } } : { ...cp, window: null, completedDays: w.days };
      await save();
    }
    const more = Boolean(cp.window || nextStage(cp.completedDays, account.historyTargetDays));
    await finish("succeeded", { lastSuccessAt: now(), consecutiveFailures: 0, lastError: null, nextSyncAt: new Date(now().getTime() + (more ? 15 : account.syncIntervalSeconds) * 1000) });
    return { status: "succeeded", ...stats, historyComplete: !more };
  } catch (e) {
    if (e instanceof RateLimitedError) {
      await finish("rate_limited", { nextSyncAt: new Date(now().getTime() + e.retryAfterSeconds * 1000), lastError: `Provider asked Sinkur to wait ${e.retryAfterSeconds}s.` });
      return { status: "rate_limited", ...stats, error: e.message };
    }
    if (e instanceof ReauthRequiredError) {
      await finish("needs_reauth", { status: "needs_reauth", lastError: e.message });
      return { status: "needs_reauth", ...stats, error: e.message };
    }
    const message = (e instanceof Error ? e.message : "sync failed").slice(0, 300);
    const failures = account.consecutiveFailures + 1;
    await finish("failed", { consecutiveFailures: failures, lastError: message, nextSyncAt: new Date(now().getTime() + backoffSeconds(account.syncIntervalSeconds, failures) * 1000) });
    return { status: "failed", ...stats, error: message };
  } finally {
    await adapter?.close?.().catch(() => undefined);
  }

  async function finish(status: string, patch: Partial<typeof mailAccounts.$inferInsert>) {
    await db.update(mailAccounts).set({ ...patch, checkpoint: cp, leaseUntil: null, messagesSynced: sql`${mailAccounts.messagesSynced} + ${stats.added}`, updatedAt: new Date() }).where(eq(mailAccounts.id, accountId));
    await db.update(mailSyncRuns).set({ status, stageDays: cp.window?.days ?? cp.completedDays ?? null, ...stats, error: typeof patch.lastError === "string" ? patch.lastError : null, finishedAt: new Date() }).where(eq(mailSyncRuns.id, run!.id));
  }
}
