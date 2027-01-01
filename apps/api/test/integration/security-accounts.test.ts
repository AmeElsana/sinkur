import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { createDb, tenants, customers, securitySettings } from "@sinkur/db";
import { eq } from "drizzle-orm";
import { createBackup, restoreBackup, readBackup } from "../../src/lib/backup.js";

// Two throwaway businesses, so accounts, network settings and restores never touch other suites' data.
const base = process.env.API_URL ?? "http://127.0.0.1:3001";
const enabled = Boolean(process.env.DEV_TENANT_ID && process.env.RUN_INTEGRATION_TESTS && process.env.DATABASE_URL);
let tenantId = "";
let otherTenantId = "";
let db: ReturnType<typeof createDb>;
const OWNER_PW = "fictional-owner-pass-1";

type Opts = { method?: string; json?: unknown; session?: string; ip?: string; dev?: string; tenant?: string };
async function api(path: string, o: Opts = {}) {
  const method = o.method ?? "GET";
  const headers: Record<string, string> = { "content-type": "application/json", "idempotency-key": randomUUID() };
  if (o.session) headers["x-sinkur-session"] = o.session;
  if (o.ip) headers["x-sinkur-client-ip"] = o.ip;
  if (o.dev) headers["x-clerk-user-id"] = o.dev;
  const res = await fetch(`${base}/v1/tenants/${o.tenant ?? tenantId}${path}`, { method, headers, body: o.json !== undefined ? JSON.stringify(o.json) : method === "GET" ? undefined : "{}" });
  return { status: res.status, body: (await res.json().catch(() => ({}))) as any };
}
const login = async (email: string, password: string) => api("/auth/login", { method: "POST", json: { email, password } });

describe.runIf(enabled)("local accounts, roles, network access and backups", () => {
  let owner = "";
  beforeAll(async () => {
    db = createDb(process.env.DATABASE_URL!);
    const made = await db.insert(tenants).values([{ slug: "sec-a-" + randomUUID().slice(0, 12), name: "Fictional Security Co" }, { slug: "sec-b-" + randomUUID().slice(0, 12), name: "Fictional Neighbor Co" }]).returning();
    tenantId = made[0]!.id;
    otherTenantId = made[1]!.id;
  });
  afterAll(async () => {
    await db.delete(tenants).where(eq(tenants.id, tenantId));
    await db.delete(tenants).where(eq(tenants.id, otherTenantId));
    await (db as unknown as { $client: { end: () => Promise<void> } }).$client.end();
  });

  it("creates exactly one owner on first run, then requires sign-in", async () => {
    expect((await api("/auth/status")).body.hasUsers).toBe(false);
    expect((await api("/auth/bootstrap", { method: "POST", json: { email: "owner@fictional.example", displayName: "Owner", password: "short" } })).status).toBe(400);
    // Not from this computer: refused.
    expect((await api("/auth/bootstrap", { method: "POST", ip: "192.168.1.40", json: { email: "owner@fictional.example", displayName: "Owner", password: OWNER_PW } })).status).toBe(403);
    const [a, b] = await Promise.all([
      api("/auth/bootstrap", { method: "POST", json: { email: "Owner@Fictional.example", displayName: "Owner", password: OWNER_PW } }),
      api("/auth/bootstrap", { method: "POST", json: { email: "owner@fictional.example", displayName: "Racing Owner", password: OWNER_PW } }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
    // Creating the owner signs them in, so the account list shows a sign-in time straight away.
    const first = (a.status === 201 ? a : b).body.token;
    expect((await api("/auth/me", { session: first })).body.user.lastLoginAt).toBeTruthy();
    const s = await login("owner@fictional.example", OWNER_PW);
    expect(s.status).toBe(200);
    owner = s.body.token;
    expect(s.body.passwordHash).toBeUndefined();
    const me = await api("/auth/me", { session: owner });
    expect(me.body.user.rolePreset).toBe("owner");
    expect(me.body.user.permissions).toContain("users.manage");
    expect((await api("/auth/me", { session: "ss_not-a-real-session" })).status).toBe(401);
  });

  it("locks an account after repeated wrong passwords", async () => {
    await api("/users", { method: "POST", session: owner, json: { email: "lock@fictional.example", displayName: "Lock Test", rolePreset: "dispatcher", temporaryPassword: "temporary-pass-1" } });
    for (let i = 0; i < 5; i++) expect((await login("lock@fictional.example", "wrong-password")).status).toBe(401);
    expect((await login("lock@fictional.example", "temporary-pass-1")).status).toBe(423);
    const [u] = (await api("/users", { session: owner })).body.items.filter((x: any) => x.email === "lock@fictional.example");
    expect((await api(`/users/${u.id}`, { method: "PATCH", session: owner, json: { unlock: true } })).status).toBe(200);
    const ok = await login("lock@fictional.example", "temporary-pass-1");
    expect(ok.status).toBe(200);
    expect(ok.body.user.mustChangePassword).toBe(true);
    // Unknown accounts get the same answer as wrong passwords.
    expect((await login("nobody@fictional.example", "whatever-pass-1")).body.error).toBe("invalid_credentials");
  });

  it("applies role presets and individual permissions; unauthorized employees are refused", async () => {
    const mk = async (email: string, rolePreset: string, permissionOverrides?: unknown) => {
      const r = await api("/users", { method: "POST", session: owner, json: { email, displayName: email.split("@")[0], rolePreset, temporaryPassword: "temporary-pass-1", permissionOverrides } });
      expect(r.status).toBe(201);
      return (await login(email, "temporary-pass-1")).body.token as string;
    };
    const tech = await mk("tech@fictional.example", "technician");
    const accountant = await mk("books@fictional.example", "accountant");
    const dispatcher = await mk("dispatch@fictional.example", "dispatcher", { grant: ["billing.finalize"] });
    expect((await api("/users", { method: "POST", session: owner, json: { email: "TECH@fictional.example", displayName: "Dup", rolePreset: "technician", temporaryPassword: "temporary-pass-1" } })).status).toBe(409);

    // Technician: no office data, settings, users or backups.
    for (const [path, method] of [["/users", "GET"], ["/backups", "GET"], ["/records", "GET"], ["/invoice-numbering", "PUT"], ["/security", "GET"]] as const)
      expect((await api(path, { method, session: tech, json: method === "PUT" ? { nextNumber: 1 } : undefined })).status, `${method} ${path}`).toBe(403);
    // Accountant: sees office data and finalizes, cannot schedule or change users.
    expect((await api("/customers", { session: accountant })).status).toBe(200);
    const cust = await api("/customers", { method: "POST", session: owner, json: { name: "Fictional Permission Customer" } });
    const job = await api("/jobs", { method: "POST", session: owner, json: { customerId: cust.body.id, type: "service_call" } });
    const appt = { kind: "visit", startsAt: "2027-03-01T14:00:00Z", endsAt: "2027-03-01T15:00:00Z" };
    expect((await api(`/jobs/${job.body.id}/appointments`, { method: "POST", session: accountant, json: appt })).status).toBe(403);
    expect((await api(`/jobs/${job.body.id}/appointments`, { method: "POST", session: dispatcher, json: appt })).status).toBe(201);
    expect((await api("/users", { session: accountant })).status).toBe(403);
    // Dispatcher with an added permission can set invoice numbers; a plain accountant can too; neither can change users.
    const draft = await api("/invoices/draft", { method: "POST", session: owner, json: { openingBalance: true, legacyInvoiceRef: "OPEN-1", customerId: cust.body.id, lines: [{ description: "Opening", amountCents: 100 }] } });
    if (draft.status === 201) expect((await api(`/invoices/${draft.body.id}/number`, { method: "PUT", session: dispatcher, json: { number: "MAN-1" } })).status).not.toBe(403);
    // Revoking a preset permission takes effect at once.
    const [d] = (await api("/users", { session: owner })).body.items.filter((x: any) => x.email === "dispatch@fictional.example");
    expect((await api(`/users/${d.id}`, { method: "PATCH", session: owner, json: { permissionOverrides: { revoke: ["schedule.manage"] } } })).status).toBe(200);
    expect((await api(`/jobs/${job.body.id}/appointments`, { method: "POST", session: dispatcher, json: { ...appt, startsAt: "2027-03-02T14:00:00Z", endsAt: "2027-03-02T15:00:00Z" } })).status).toBe(403);
    // Turning an account off signs it out.
    const [t] = (await api("/users", { session: owner })).body.items.filter((x: any) => x.email === "tech@fictional.example");
    expect((await api(`/users/${t.id}`, { method: "PATCH", session: owner, json: { active: false } })).status).toBe(200);
    expect((await api("/auth/me", { session: tech })).status).toBe(401);
    expect((await login("tech@fictional.example", "temporary-pass-1")).status).toBe(403);
    // The only owner cannot be demoted or turned off.
    const [o] = (await api("/users", { session: owner })).body.items.filter((x: any) => x.rolePreset === "owner");
    expect((await api(`/users/${o.id}`, { method: "PATCH", session: owner, json: { rolePreset: "dispatcher" } })).status).toBe(409);
    expect((await api(`/users/${o.id}`, { method: "PATCH", session: owner, json: { active: false } })).status).toBe(409);
  });

  it("keeps businesses isolated: a session works only for its own business", async () => {
    expect((await api("/customers", { session: owner, tenant: otherTenantId })).status).toBe(401);
    expect((await api("/auth/me", { session: owner, tenant: otherTenantId })).status).toBe(401);
  });

  it("refuses network requests unless network access is on, and never trusts the development identity over the network", async () => {
    expect((await api("/customers", { ip: "192.168.1.40", dev: "user_bootstrap_admin" })).status).toBe(403);
    expect((await login("owner@fictional.example", OWNER_PW).then(() => api("/auth/login", { method: "POST", ip: "192.168.1.40", json: { email: "owner@fictional.example", password: OWNER_PW } }))).status).toBe(403);
    // Network access cannot be turned on from another computer.
    expect((await api("/security", { method: "PUT", session: owner, ip: "192.168.1.40", json: { lanEnabled: true } })).status).toBe(403);
    await db.insert(securitySettings).values({ tenantId, lanEnabled: true }).onConflictDoUpdate({ target: securitySettings.tenantId, set: { lanEnabled: true } });
    expect((await api("/customers", { ip: "192.168.1.40", dev: "user_bootstrap_admin" })).status).toBe(401);
    const remote = await api("/auth/login", { method: "POST", ip: "192.168.1.40", json: { email: "owner@fictional.example", password: OWNER_PW } });
    expect(remote.status).toBe(200);
    expect((await api("/customers", { ip: "192.168.1.40", session: remote.body.token })).status).toBe(200);
    // Restores stay on this computer even with network access on.
    expect((await api("/backups/restore", { method: "POST", ip: "192.168.1.40", session: remote.body.token, json: { fileName: "x", confirm: "x" } })).status).toBe(403);
    await db.update(securitySettings).set({ lanEnabled: false }).where(eq(securitySettings.tenantId, tenantId));
  });

  it("backs up and restores one business exactly, rejects damaged files, and leaves other businesses alone", async () => {
    const dir = await mkdtemp(join(tmpdir(), "sinkur-backup-test-"));
    try {
      await db.insert(customers).values({ tenantId: otherTenantId, name: "Fictional Neighbor Customer" });
      const snap = async (t: string) => (await db.select({ id: customers.id, name: customers.name }).from(customers).where(eq(customers.tenantId, t))).map((c) => `${c.id}:${c.name}`).sort();
      const before = await snap(tenantId);
      const neighbor = await snap(otherTenantId);
      const b = await createBackup(db, tenantId, { dir });
      expect(b.tables.local_users).toBeGreaterThan(0);
      expect(b.tables.auth_sessions).toBeUndefined();
      const parsed = await readBackup(b.path);
      expect(parsed.manifest.tenantId).toBe(tenantId);
      expect([...(parsed.data.get("customers") ?? [])].every((r: any) => r.tenant_id === tenantId)).toBe(true);

      // Change things after the backup.
      await db.insert(customers).values({ tenantId, name: "Fictional Added After Backup" });
      await db.update(customers).set({ name: "Renamed After Backup" }).where(eq(customers.tenantId, tenantId));
      expect(await snap(tenantId)).not.toEqual(before);

      // A damaged or truncated backup is refused and nothing changes.
      const raw = gunzipSync(await readFile(b.path)).toString("utf8");
      const tampered = join(dir, "tampered.sinkurbackup");
      await writeFile(tampered, gzipSync(raw.replace("Fictional Permission Customer", "Fictional Tampered Customer")));
      await expect(restoreBackup(db, tampered, { dir })).rejects.toThrow(/integrity/);
      const truncated = join(dir, "truncated.sinkurbackup");
      await writeFile(truncated, gzipSync(raw.split("\n").slice(0, -3).join("\n") + "\n"));
      await expect(restoreBackup(db, truncated, { dir })).rejects.toThrow(/damaged|incomplete|integrity/);
      await expect(restoreBackup(db, b.path, { dir, expectTenantId: otherTenantId })).rejects.toThrow(/different business/);
      const changed = await snap(tenantId);

      const r = await restoreBackup(db, b.path, { dir });
      expect(r.safetyBackup).toMatch(/before-restore/);
      expect(await snap(tenantId)).toEqual(before);
      expect(await snap(otherTenantId)).toEqual(neighbor);
      // Accounts came back; the safety backup holds the changed state, so the restore can be undone.
      expect((await login("owner@fictional.example", OWNER_PW)).status).toBe(200);
      await restoreBackup(db, join(dir, r.safetyBackup!), { dir });
      expect(await snap(tenantId)).toEqual(changed);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("creates and lists backups through the API and requires confirmation to restore", async () => {
    const s = (await login("owner@fictional.example", OWNER_PW)).body.token;
    const made = await api("/backups", { method: "POST", session: s });
    expect(made.status).toBe(201);
    const list = await api("/backups", { session: s });
    expect(list.body.files.map((f: any) => f.fileName)).toContain(made.body.fileName);
    expect((await api("/backups/restore", { method: "POST", session: s, json: { fileName: made.body.fileName } })).body.error).toBe("confirm_required");
    expect((await api("/backups/restore", { method: "POST", session: s, json: { fileName: "../../etc/passwd", confirm: "../../etc/passwd" } })).status).toBe(400);
    const dl = await fetch(`${base}/v1/tenants/${tenantId}/backups/${made.body.fileName}/download`, { headers: { "x-sinkur-session": s } });
    expect(dl.status).toBe(200);
    expect((await api(`/backups/${made.body.fileName}/download`, { session: s, tenant: otherTenantId })).status).toBe(401);
  });
});
