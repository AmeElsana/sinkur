import { describe, it, expect, afterAll } from "vitest";
import { eq, and, like } from "drizzle-orm";
import { createDb, mailAccounts, mailboxMessages } from "@sinkur/db";
import { syncAccount } from "../../src/lib/mail/engine.js";
import { RateLimitedError, ReauthRequiredError } from "../../src/lib/mail/errors.js";
import type { MailAdapter } from "../../src/lib/mail/types.js";

const tenant = process.env.DEV_TENANT_ID!;
const enabled = Boolean(tenant && process.env.RUN_INTEGRATION_TESTS && process.env.DATABASE_URL);
const db = enabled ? createDb(process.env.DATABASE_URL!) : (null as never);
const DAY = 86_400_000;
const tag = Date.now();

type Msg = { id: string; at: number; raw: Buffer };
function message(id: string, daysAgo: number, now: number, extra = ""): Msg {
  const at = now - daysAgo * DAY;
  return { id, at, raw: Buffer.from(`Message-ID: <${id}@fixture.test>\r\nDate: ${new Date(at).toUTCString()}\r\nFrom: Fictional Manager <pm@fixture-pm.test>\r\nTo: office@fixture-co.test\r\nSubject: ${id}\r\n\r\nPlease repair the faucet. ${extra}`) };
}

/** In-memory mailbox with paging (page size 2) and optional fault injection. */
function scripted(messages: Msg[], opts: { failOnFetch?: Set<string>; newMail?: Msg[] } = {}): MailAdapter & { fetched: string[] } {
  const fetched: string[] = [];
  return {
    fetched,
    async address() { return "unused"; },
    async startIncremental() { return "t0"; },
    async listIncremental(token) { return token === "t0" && opts.newMail?.length ? { ids: opts.newMail.map((m) => m.id), cursor: null, token: "t1" } : { ids: [], cursor: null, token }; },
    async listWindow(from, to, cursor) {
      const all = messages.filter((m) => m.at >= from.getTime() && (!to || m.at < to.getTime())).sort((a, b) => b.at - a.at).map((m) => m.id);
      const start = cursor ? Number(cursor) : 0;
      return { ids: all.slice(start, start + 2), cursor: start + 2 < all.length ? String(start + 2) : null };
    },
    async fetchRaw(id) {
      if (opts.failOnFetch?.has(id)) { opts.failOnFetch.delete(id); throw new Error("network dropped"); }
      fetched.push(id);
      const m = [...messages, ...(opts.newMail ?? [])].find((x) => x.id === id);
      return m ? { raw: m.raw, folder: "INBOX" } : null;
    },
  };
}

async function account(address: string, patch: Partial<typeof mailAccounts.$inferInsert> = {}) {
  const [row] = await db.insert(mailAccounts).values({ tenantId: tenant, provider: "fixture", address, ...patch }).returning();
  return row!;
}
const reload = async (id: string) => (await db.select().from(mailAccounts).where(eq(mailAccounts.id, id)))[0]!;
const stored = async (address: string) => db.select().from(mailboxMessages).where(and(eq(mailboxMessages.tenantId, tenant), eq(mailboxMessages.mailboxAddress, address)));

describe.runIf(enabled)("mail sync engine (synthetic mailboxes, real database)", () => {
  afterAll(async () => {
    // Keep synthetic accounts away from the live scheduler once the test is done.
    await db.update(mailAccounts).set({ status: "disconnected" }).where(and(eq(mailAccounts.tenantId, tenant), like(mailAccounts.address, `%-${tag}@fixture-co.test`)));
    await (db as unknown as { $client: { end: () => Promise<void> } }).$client.end(); });

  it("imports history progressively (7 → 30 → 90 days) and only reaches older mail when asked", async () => {
    const now = Date.now();
    const msgs = [message(`p-${tag}-1`, 2, now), message(`p-${tag}-2`, 20, now), message(`p-${tag}-3`, 60, now), message(`p-${tag}-4`, 200, now)];
    const acct = await account(`progressive-${tag}@fixture-co.test`);
    const r = await syncAccount(db, acct.id, async () => scripted(msgs));
    expect(r).toMatchObject({ status: "succeeded", added: 3, historyComplete: true });
    const after = await reload(acct.id);
    expect(after.checkpoint.completedDays).toBe(90);
    expect(after.messagesSynced).toBe(3);
    expect((await stored(acct.address)).map((m) => m.subject).sort()).toEqual([`p-${tag}-1`, `p-${tag}-2`, `p-${tag}-3`]);
    await db.update(mailAccounts).set({ historyTargetDays: 0 }).where(eq(mailAccounts.id, acct.id));
    const older = await syncAccount(db, acct.id, async () => scripted(msgs));
    expect(older).toMatchObject({ status: "succeeded", added: 1 });
  });

  it("resumes an interrupted import from the saved page without re-importing earlier pages", async () => {
    const now = Date.now();
    const msgs = Array.from({ length: 6 }, (_, i) => message(`i-${tag}-${i}`, 1 + i * 0.1, now));
    const acct = await account(`interrupted-${tag}@fixture-co.test`, { historyTargetDays: 7 });
    const failing = scripted(msgs, { failOnFetch: new Set([`i-${tag}-3`]) });
    const first = await syncAccount(db, acct.id, async () => failing);
    expect(first.status).toBe("failed");
    const mid = await reload(acct.id);
    expect(mid.consecutiveFailures).toBe(1);
    expect(mid.checkpoint.window?.cursor).toBe("2");
    expect(mid.leaseUntil).toBeNull();
    expect(mid.nextSyncAt.getTime()).toBeGreaterThan(Date.now() + 200_000);
    const resumed = scripted(msgs);
    const second = await syncAccount(db, acct.id, async () => resumed);
    expect(second).toMatchObject({ status: "succeeded", historyComplete: true });
    expect(resumed.fetched).not.toContain(`i-${tag}-0`);
    expect(resumed.fetched).not.toContain(`i-${tag}-1`);
    expect((await stored(acct.address)).length).toBe(6);
    expect((await reload(acct.id)).consecutiveFailures).toBe(0);
  });

  it("recovers after a restart: an expired lease is reclaimed, a live lease is respected", async () => {
    const acct = await account(`restart-${tag}@fixture-co.test`, { leaseUntil: new Date(Date.now() + 60_000) });
    expect((await syncAccount(db, acct.id, async () => scripted([]))).status).toBe("busy");
    await db.update(mailAccounts).set({ leaseUntil: new Date(Date.now() - 1000) }).where(eq(mailAccounts.id, acct.id));
    expect((await syncAccount(db, acct.id, async () => scripted([message(`r-${tag}`, 1, Date.now())]))).status).toBe("succeeded");
  });

  it("marks an account for reconnection when its OAuth sign-in has expired, and stops scheduling it", async () => {
    const acct = await account(`expired-${tag}@fixture-co.test`);
    const r = await syncAccount(db, acct.id, async () => { throw new ReauthRequiredError(); });
    expect(r.status).toBe("needs_reauth");
    const after = await reload(acct.id);
    expect(after.status).toBe("needs_reauth");
    expect(after.lastError).toMatch(/Reconnect/);
    expect((await syncAccount(db, acct.id, async () => scripted([]))).status).toBe("busy");
  });

  it("waits out provider rate limits without counting a failure", async () => {
    const acct = await account(`limited-${tag}@fixture-co.test`);
    const r = await syncAccount(db, acct.id, async () => { const a = scripted([]); a.startIncremental = async () => { throw new RateLimitedError(120); }; return a; });
    expect(r.status).toBe("rate_limited");
    const after = await reload(acct.id);
    expect(after.consecutiveFailures).toBe(0);
    expect(after.status).toBe("active");
    expect(after.nextSyncAt.getTime()).toBeGreaterThan(Date.now() + 100_000);
  });

  it("stores the same email received in two inboxes once for review, keeping each inbox's copy", async () => {
    const now = Date.now();
    const shared = message(`dup-${tag}`, 1, now, `Work order: WO-D${tag}`);
    const a = await account(`office-${tag}@fixture-co.test`, { historyTargetDays: 7 });
    const b = await account(`owner-${tag}@fixture-co.test`, { historyTargetDays: 7 });
    await syncAccount(db, a.id, async () => scripted([shared]));
    await syncAccount(db, b.id, async () => scripted([shared]));
    const [first] = await stored(a.address);
    const [second] = await stored(b.address);
    expect(first!.duplicateOfId).toBeNull();
    expect(second!.duplicateOfId).toBe(first!.id);
    // Re-running is idempotent.
    expect((await syncAccount(db, b.id, async () => scripted([shared]))).added).toBe(0);
  });

  it("picks up new mail after the initial import", async () => {
    const now = Date.now();
    const acct = await account(`incremental-${tag}@fixture-co.test`, { historyTargetDays: 7 });
    await syncAccount(db, acct.id, async () => scripted([]));
    const fresh = message(`new-${tag}`, 0, now);
    const r = await syncAccount(db, acct.id, async () => scripted([], { newMail: [fresh] }));
    expect(r.added).toBe(1);
    expect((await reload(acct.id)).checkpoint.incremental).toBe("t1");
  });
});
