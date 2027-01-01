import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { mailAccounts, mailSyncRuns, type Db } from "@sinkur/db";
import { requireAdmin, requireDispatcher } from "../../plugins/tenant-auth.js";
import { credentialStore } from "../../lib/credential-store.js";
import { beginAuthorization, exchangeCode, providerAvailable, takePending } from "../../lib/mail/oauth.js";
import { adapterFor, fixtureMailEnabled, forgetAccessToken } from "../../lib/mail/accounts.js";
import { syncAccount } from "../../lib/mail/engine.js";
import { gmailAdapter } from "../../lib/mail/gmail.js";
import { graphAdapter } from "../../lib/mail/graph.js";
import { imapAdapter } from "../../lib/mail/imap.js";
import { ReauthRequiredError } from "../../lib/mail/errors.js";
import { recordTimeline } from "../../lib/timeline.js";

type Params = { tenantId: string; id: string };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const email = /^[^@\s]{1,64}@[^@\s]{1,255}\.[^@\s]{2,63}$/;

/** Only loopback redirects: the OAuth result must come back to this computer. */
export function validRedirect(raw: unknown) {
  if (typeof raw !== "string" || raw.length > 300) return null;
  try {
    const u = new URL(raw);
    return u.protocol === "http:" && (u.hostname === "127.0.0.1" || u.hostname === "localhost" || u.hostname === "[::1]") && u.pathname === "/api/oauth/callback" && !u.search && !u.hash ? u.toString() : null;
  } catch { return null; }
}

function publicAccount(a: typeof mailAccounts.$inferSelect) {
  const cp = a.checkpoint ?? {};
  return {
    id: a.id, provider: a.provider, address: a.address, displayName: a.displayName, status: a.status,
    historyTargetDays: a.historyTargetDays, historyCompletedDays: cp.completedDays ?? 0, historyInProgressDays: cp.window?.days ?? null,
    syncIntervalSeconds: a.syncIntervalSeconds, syncing: Boolean(a.leaseUntil && a.leaseUntil > new Date()),
    lastSyncAt: a.lastSyncAt, lastSuccessAt: a.lastSuccessAt, nextSyncAt: a.nextSyncAt, lastError: a.lastError,
    consecutiveFailures: a.consecutiveFailures, messagesSynced: a.messagesSynced, createdAt: a.createdAt,
  };
}

export async function registerMailAccounts(app: FastifyInstance, db: Db) {
  const root = "/v1/tenants/:tenantId/mail-accounts";
  const find = async (tenantId: string, id: string) => {
    if (!uuid.test(id)) return null;
    const [row] = await db.select().from(mailAccounts).where(and(eq(mailAccounts.tenantId, tenantId), eq(mailAccounts.id, id)));
    return row ?? null;
  };
  const kick = (id: string, tenantId: string, trigger: "manual" | "connect") =>
    syncAccount(db, id, (a) => adapterFor(a), { trigger, tenantId }).catch(() => undefined);

  async function saveAccount(tenantId: string, actor: string, input: { provider: string; address: string; secret: string | null; imapHost?: string; imapPort?: number; reconnectId?: string | null }) {
    const store = await credentialStore();
    const [existing] = await db.select().from(mailAccounts).where(and(eq(mailAccounts.tenantId, tenantId), eq(mailAccounts.provider, input.provider), eq(mailAccounts.address, input.address)));
    if (input.reconnectId && existing?.id !== input.reconnectId) throw new Error("different_account");
    const credentialRef = existing?.credentialRef ?? (input.secret ? `mail:${tenantId}:${randomUUID()}` : null);
    if (input.secret && credentialRef) await store.set(credentialRef, input.secret);
    const values = { status: "active", credentialRef, imapHost: input.imapHost ?? null, imapPort: input.imapPort ?? null, lastError: null, consecutiveFailures: 0, nextSyncAt: new Date(), updatedAt: new Date() };
    const [row] = existing
      ? await db.update(mailAccounts).set(values).where(eq(mailAccounts.id, existing.id)).returning()
      : await db.insert(mailAccounts).values({ tenantId, provider: input.provider, address: input.address, ...values }).returning();
    forgetAccessToken(row!.id);
    await recordTimeline(db, { tenantId, aggregateType: "mail_account", aggregateId: row!.id, eventType: existing ? "mail_account_reconnected" : "mail_account_connected", actorSubject: actor, payload: { provider: input.provider } });
    return row!;
  }

  app.get<{ Params: Params }>(root, async (req, reply) => {
    if (!requireDispatcher(req.auth)) return reply.code(403).send({ error: "forbidden" });
    const rows = await db.select().from(mailAccounts).where(eq(mailAccounts.tenantId, req.params.tenantId)).orderBy(mailAccounts.createdAt);
    return {
      accounts: rows.map(publicAccount),
      providers: { gmail: providerAvailable("gmail"), microsoft: providerAvailable("microsoft"), imap: true, fixture: fixtureMailEnabled() },
      credentialStore: (await credentialStore()).kind,
    };
  });

  app.get<{ Params: Params }>(root + "/:id/runs", async (req, reply) => {
    if (!requireDispatcher(req.auth)) return reply.code(403).send({ error: "forbidden" });
    if (!(await find(req.params.tenantId, req.params.id))) return reply.code(404).send({ error: "not_found" });
    const runs = await db.select().from(mailSyncRuns).where(and(eq(mailSyncRuns.tenantId, req.params.tenantId), eq(mailSyncRuns.accountId, req.params.id))).orderBy(desc(mailSyncRuns.startedAt)).limit(10);
    return { runs };
  });

  app.post<{ Params: Params; Body: { provider?: string; redirectUri?: string; reconnectId?: string } }>(root + "/oauth/start", async (req, reply) => {
    if (!requireAdmin(req.auth)) return reply.code(403).send({ error: "admin_required" });
    const provider = req.body?.provider;
    if (provider !== "gmail" && provider !== "microsoft") return reply.code(400).send({ error: "invalid_provider" });
    if (!providerAvailable(provider)) return reply.code(409).send({ error: "provider_not_configured", message: "This Sinkur build has no sign-in client for this provider yet. Use IMAP, or ask the Sinkur publisher for a build with Google and Microsoft sign-in enabled." });
    const redirectUri = validRedirect(req.body?.redirectUri);
    if (!redirectUri) return reply.code(400).send({ error: "invalid_redirect" });
    let loginHint: string | undefined;
    if (req.body?.reconnectId) {
      const acct = await find(req.params.tenantId, req.body.reconnectId);
      if (!acct || acct.provider !== provider) return reply.code(404).send({ error: "not_found" });
      loginHint = acct.address;
    }
    return beginAuthorization({ tenantId: req.params.tenantId, provider, redirectUri, reconnectId: req.body?.reconnectId ?? null, loginHint });
  });

  app.post<{ Params: Params; Body: { state?: string; code?: string } }>(root + "/oauth/complete", async (req, reply) => {
    if (!requireAdmin(req.auth)) return reply.code(403).send({ error: "admin_required" });
    const { state, code } = req.body ?? {};
    if (typeof state !== "string" || typeof code !== "string" || code.length > 4096) return reply.code(400).send({ error: "invalid_callback" });
    const pendingAuth = takePending(state, req.params.tenantId);
    if (!pendingAuth) return reply.code(400).send({ error: "expired_or_unknown_state", message: "This sign-in link expired. Start the connection again." });
    try {
      const tokens = await exchangeCode(pendingAuth, code);
      if (!tokens.refreshToken) return reply.code(502).send({ error: "no_refresh_token", message: "The provider did not grant offline access. Try connecting again." });
      const access = async () => tokens.accessToken;
      const address = await (pendingAuth.provider === "gmail" ? gmailAdapter(access) : graphAdapter(access)).address();
      if (!email.test(address)) return reply.code(502).send({ error: "no_address" });
      const row = await saveAccount(req.params.tenantId, req.auth!.clerkUserId, { provider: pendingAuth.provider, address, secret: tokens.refreshToken, reconnectId: pendingAuth.reconnectId });
      void kick(row.id, req.params.tenantId, "connect");
      return { account: publicAccount(row) };
    } catch (e) {
      if (e instanceof Error && e.message === "different_account") return reply.code(409).send({ error: "different_account", message: "You signed in with a different mailbox than the one being reconnected." });
      return reply.code(502).send({ error: "oauth_failed", message: "Sign-in could not be completed. Try again." });
    }
  });

  app.post<{ Params: Params; Body: { host?: string; port?: number; address?: string; password?: string } }>(root + "/imap", async (req, reply) => {
    if (!requireAdmin(req.auth)) return reply.code(403).send({ error: "admin_required" });
    const { host, address, password } = req.body ?? {};
    const port = Number(req.body?.port ?? 993);
    if (typeof host !== "string" || !/^([a-z0-9-]+\.)+[a-z]{2,63}$/i.test(host) || port !== 993 || typeof address !== "string" || !email.test(address.trim()) || typeof password !== "string" || !password || password.length > 512)
      return reply.code(400).send({ error: "invalid_imap", message: "Enter the IMAP server, your email address and an app password. Secure port 993 is required." });
    const normalized = address.trim().toLowerCase();
    if (process.env.SINKUR_IMAP_SKIP_VERIFY !== "1") {
      const probe = imapAdapter({ host, port, user: normalized, password });
      try { await probe.startIncremental(new Date()); }
      catch (e) { return reply.code(e instanceof ReauthRequiredError ? 401 : 502).send({ error: "imap_failed", message: e instanceof ReauthRequiredError ? "The mail server rejected that address or app password." : "Could not reach that mail server." }); }
      finally { await probe.close?.(); }
    }
    const row = await saveAccount(req.params.tenantId, req.auth!.clerkUserId, { provider: "imap", address: normalized, secret: password, imapHost: host.toLowerCase(), imapPort: port });
    void kick(row.id, req.params.tenantId, "connect");
    return { account: publicAccount(row) };
  });

  app.post<{ Params: Params; Body: { address?: string } }>(root + "/fixture", async (req, reply) => {
    if (!requireAdmin(req.auth)) return reply.code(403).send({ error: "admin_required" });
    if (!fixtureMailEnabled()) return reply.code(404).send({ error: "not_found" });
    const address = req.body?.address?.trim().toLowerCase();
    if (!address || !email.test(address)) return reply.code(400).send({ error: "invalid_address" });
    const row = await saveAccount(req.params.tenantId, req.auth!.clerkUserId, { provider: "fixture", address, secret: null });
    return { account: publicAccount(row) };
  });

  app.post<{ Params: Params; Querystring: { wait?: string } }>(root + "/:id/sync", async (req, reply) => {
    if (!requireDispatcher(req.auth)) return reply.code(403).send({ error: "forbidden" });
    const acct = await find(req.params.tenantId, req.params.id);
    if (!acct) return reply.code(404).send({ error: "not_found" });
    if (acct.status !== "active") return reply.code(409).send({ error: "account_not_active", message: acct.status === "paused" ? "Resume this account to sync it." : "Reconnect this account before syncing." });
    if (req.query.wait === "1") return syncAccount(db, acct.id, (a) => adapterFor(a), { trigger: "manual", tenantId: req.params.tenantId });
    void kick(acct.id, req.params.tenantId, "manual");
    return reply.code(202).send({ started: true });
  });

  for (const action of ["pause", "resume"] as const) {
    app.post<{ Params: Params }>(`${root}/:id/${action}`, async (req, reply) => {
      if (!requireDispatcher(req.auth)) return reply.code(403).send({ error: "forbidden" });
      const acct = await find(req.params.tenantId, req.params.id);
      if (!acct) return reply.code(404).send({ error: "not_found" });
      const allowed = action === "pause" ? acct.status === "active" : acct.status === "paused";
      if (!allowed) return reply.code(409).send({ error: "invalid_state" });
      const [row] = await db.update(mailAccounts).set({ status: action === "pause" ? "paused" : "active", nextSyncAt: new Date(), updatedAt: new Date() }).where(eq(mailAccounts.id, acct.id)).returning();
      return { account: publicAccount(row!) };
    });
  }

  app.patch<{ Params: Params; Body: { historyTargetDays?: number; syncIntervalSeconds?: number } }>(root + "/:id", async (req, reply) => {
    if (!requireAdmin(req.auth)) return reply.code(403).send({ error: "admin_required" });
    const acct = await find(req.params.tenantId, req.params.id);
    if (!acct) return reply.code(404).send({ error: "not_found" });
    const { historyTargetDays, syncIntervalSeconds } = req.body ?? {};
    if (historyTargetDays !== undefined && ![7, 30, 90, 0].includes(historyTargetDays)) return reply.code(400).send({ error: "invalid_history" });
    if (syncIntervalSeconds !== undefined && (!Number.isInteger(syncIntervalSeconds) || syncIntervalSeconds < 60 || syncIntervalSeconds > 86400)) return reply.code(400).send({ error: "invalid_interval" });
    const [row] = await db.update(mailAccounts).set({ ...(historyTargetDays !== undefined ? { historyTargetDays, nextSyncAt: new Date() } : {}), ...(syncIntervalSeconds !== undefined ? { syncIntervalSeconds } : {}), updatedAt: new Date() }).where(eq(mailAccounts.id, acct.id)).returning();
    return { account: publicAccount(row!) };
  });

  // Disconnect removes the saved credential from this computer. Imported mail and records stay.
  app.delete<{ Params: Params }>(root + "/:id", async (req, reply) => {
    if (!requireAdmin(req.auth)) return reply.code(403).send({ error: "admin_required" });
    const acct = await find(req.params.tenantId, req.params.id);
    if (!acct) return reply.code(404).send({ error: "not_found" });
    if (acct.credentialRef) await (await credentialStore()).delete(acct.credentialRef);
    forgetAccessToken(acct.id);
    const [row] = await db.update(mailAccounts).set({ status: "disconnected", credentialRef: null, leaseUntil: null, updatedAt: new Date() }).where(eq(mailAccounts.id, acct.id)).returning();
    await recordTimeline(db, { tenantId: req.params.tenantId, aggregateType: "mail_account", aggregateId: acct.id, eventType: "mail_account_disconnected", actorSubject: req.auth!.clerkUserId, payload: { provider: acct.provider } });
    return { account: publicAccount(row!) };
  });
}
