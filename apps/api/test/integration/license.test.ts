import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { createDb, tenants, commercialLicense, staffMemberships } from "@sinkur/db";
import { eq } from "drizzle-orm";
import { issueLicense } from "../../scripts/issue-license.js";

// Needs the API started with SINKUR_LICENSE_PUBLIC_KEY (the public half of SINKUR_TEST_LICENSE_KEY)
// and SINKUR_LICENSE_SERVER=http://127.0.0.1:4399, where this test runs a stand-in license server.
const base = process.env.API_URL ?? "http://127.0.0.1:3001";
const keyFile = process.env.SINKUR_TEST_LICENSE_KEY;
const enabled = Boolean(process.env.DEV_TENANT_ID && process.env.RUN_INTEGRATION_TESTS && process.env.DATABASE_URL && keyFile);
let tenantId = "";
let db: ReturnType<typeof createDb>;
let server: Server;
const admin = "lic_owner_" + randomUUID().slice(0, 8);
const dispatcher = "lic_dispatch_" + randomUUID().slice(0, 8);
let mode: "ok" | "down" | "error" = "ok";
let installationId = "";
let seen: Record<string, unknown>[] = [];

async function api(path: string, o: { method?: string; json?: unknown; as?: string; session?: string } = {}) {
  const method = o.method ?? "GET";
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (o.session) headers["x-sinkur-session"] = o.session;
  else headers["x-clerk-user-id"] = o.as ?? admin;
  const res = await fetch(`${base}/v1/tenants/${tenantId}${path}`, { method, headers, body: o.json !== undefined ? JSON.stringify(o.json) : method === "GET" ? undefined : "{}" });
  return { status: res.status, body: (await res.json().catch(() => ({}))) as any };
}
const key = () => readFileSync(keyFile!, "utf8");
const lic = (over: Record<string, unknown> = {}) => issueLicense(key(), { accountEmail: "buyer@fictional.example", plan: "starter", seats: 2, features: ["agreements"], expiresAt: new Date(Date.now() + 365 * 86400_000).toISOString(), graceDays: 14, installationId: null, ...over } as never);

describe.runIf(enabled)("licensing, trials and entitlements", () => {
  beforeAll(async () => {
    db = createDb(process.env.DATABASE_URL!);
    const [t] = await db.insert(tenants).values({ slug: "lic-" + randomUUID().slice(0, 12), name: "Fictional License Co" }).returning();
    tenantId = t!.id;
    await db.insert(staffMemberships).values([{ tenantId, clerkUserId: admin, role: "admin" }, { tenantId, clerkUserId: dispatcher, role: "dispatcher" }]);
    server = createServer((req, res) => {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        const data = body ? JSON.parse(body) : {};
        seen.push({ path: req.url, ...data });
        if (mode === "down") return req.socket.destroy();
        if (mode === "error") return void res.writeHead(500, { "content-type": "application/json" }).end(JSON.stringify({ error: "internal" }));
        if (req.url === "/api/v1/licenses/refresh") return void res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ token: lic({ licenseId: data.licenseId, seats: 4, installationId: data.installationId }) }));
        if (req.url === "/api/v1/licenses/activate") {
          if (data.code !== "good-code" || !data.codeVerifier) return void res.writeHead(400, { "content-type": "application/json" }).end(JSON.stringify({ error: "invalid_code", message: "The sign-in code was not accepted." }));
          return void res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ token: lic({ plan: "pro", seats: 10, features: ["lan", "agreements"], installationId: data.installationId, accountEmail: "portal@fictional.example" }) }));
        }
        res.writeHead(404).end();
      });
    });
    await new Promise<void>((r) => server.listen(4399, "127.0.0.1", r));
  });
  afterAll(async () => {
    server.close();
    await db.delete(tenants).where(eq(tenants.id, tenantId));
    await (db as unknown as { $client: { end: () => Promise<void> } }).$client.end();
  });

  it("starts a 30-day trial on first look, and ends it without touching records", async () => {
    const s = await api("/license");
    expect(s.status).toBe(200);
    expect(s.body).toMatchObject({ state: "trial", seats: 5, daysLeft: 30, keyConfigured: true, serverConfigured: true });
    installationId = s.body.installationId;
    expect((await api("/license", { as: dispatcher })).status).toBe(200);
    await db.update(commercialLicense).set({ trialStartedAt: new Date(Date.now() - 31 * 86400_000) }).where(eq(commercialLicense.tenantId, tenantId));
    const ended = await api("/license");
    expect(ended.body).toMatchObject({ state: "trial_ended", seats: 0 });
    // Records stay available.
    expect((await api("/customers")).status).toBe(200);
    expect((await api("/customers", { method: "POST", json: { name: "Fictional After Trial" } })).status).toBe(201);
  });

  it("limits adding accounts to the licensed seats, but never turns existing accounts off", async () => {
    const add = (email: string) => api("/users", { method: "POST", json: { email, displayName: email.split("@")[0], rolePreset: "dispatcher", temporaryPassword: "temporary-pass-1" } });
    expect((await add("one@fictional.example")).status).toBe(402);
    expect((await api("/license/activate", { method: "POST", as: dispatcher, json: { token: lic() } })).status).toBe(403);
    expect((await api("/license/activate", { method: "POST", json: { token: "not.a-license" } })).status).toBe(400);
    expect((await api("/license/activate", { method: "POST", json: { token: lic({ installationId: randomUUID() }) } })).body.message).toMatch(/different installation/);
    const tampered = lic().replace(/^[^.]+/, Buffer.from(JSON.stringify({ seats: 999 })).toString("base64url"));
    expect((await api("/license/activate", { method: "POST", json: { token: tampered } })).status).toBe(400);
    const a = await api("/license/activate", { method: "POST", json: { token: lic() } });
    expect(a.status).toBe(200);
    expect(a.body).toMatchObject({ state: "active", seats: 2, plan: "starter", accountEmail: "buyer@fictional.example" });
    expect((await add("one@fictional.example")).status).toBe(201);
    expect((await add("two@fictional.example")).status).toBe(201);
    const third = await add("three@fictional.example");
    expect(third.status).toBe(402);
    expect(third.body.message).toMatch(/2 seats are in use/);
    // Network access is not in this plan.
    const users = (await api("/users")).body.items;
    // Lapse the license: existing accounts still sign in.
    await api("/license/activate", { method: "POST", json: { token: lic({ expiresAt: new Date(Date.now() - 30 * 86400_000).toISOString(), graceDays: 14 }) } });
    expect((await api("/license")).body.state).toBe("lapsed");
    const login = await api("/auth/login", { method: "POST", json: { email: "one@fictional.example", password: "temporary-pass-1" } });
    expect(login.status).toBe(200);
    expect((await api("/customers", { session: login.body.token })).status).toBe(200);
    // Turning an account off is always possible; turning it back on needs a seat.
    expect((await api(`/users/${users[0].id}`, { method: "PATCH", json: { active: false } })).status).toBe(200);
    expect((await api(`/users/${users[0].id}`, { method: "PATCH", json: { active: true } })).status).toBe(402);
    // Backups keep working whatever the license says.
    expect((await api("/backups", { method: "POST" })).status).toBe(201);
  });

  it("keeps the license unchanged through a license-server outage, and renews when it is back", async () => {
    await api("/license/activate", { method: "POST", json: { token: lic({ seats: 2 }) } });
    seen = [];
    for (const m of ["down", "error"] as const) {
      mode = m;
      const r = await api("/license/refresh", { method: "POST" });
      expect(r.status).toBe(200);
      expect(r.body.refreshed).toBe(false);
      expect(r.body.error).toBeTruthy();
      expect(r.body.status).toMatchObject({ state: "active", seats: 2 });
    }
    mode = "ok";
    const r = await api("/license/refresh", { method: "POST" });
    expect(r.body).toMatchObject({ refreshed: true, status: { state: "active", seats: 4, lastCheckError: null } });
    // Only license facts are sent: no names, customers or other records.
    const sent = seen.find((s) => s.path === "/api/v1/licenses/refresh")!;
    expect(Object.keys(sent).sort()).toEqual(["installationId", "licenseId", "path", "seatsInUse", "version"]);
    expect(sent.installationId).toBe(installationId);
  });

  it("activates through Sinkur account sign-in with PKCE, refusing reused or forged states", async () => {
    expect((await api("/license/connect/start", { method: "POST", json: { provider: "google", redirectUri: "https://evil.example/cb" } })).status).toBe(400);
    expect((await api("/license/connect/start", { method: "POST", json: { provider: "myspace", redirectUri: "http://localhost:3000/api/license/callback" } })).status).toBe(409);
    const start = await api("/license/connect/start", { method: "POST", json: { provider: "microsoft", redirectUri: "http://localhost:3000/api/license/callback" } });
    expect(start.status).toBe(200);
    const url = new URL(start.body.authorizeUrl);
    expect(url.origin).toBe("http://127.0.0.1:4399");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("installation_id")).toBe(installationId);
    const state = url.searchParams.get("state")!;
    expect((await api("/license/connect/complete", { method: "POST", json: { code: "good-code", state: "forged" } })).status).toBe(400);
    const done = await api("/license/connect/complete", { method: "POST", json: { code: "good-code", state } });
    expect(done.status).toBe(200);
    expect(done.body).toMatchObject({ accountEmail: "portal@fictional.example", status: { state: "active", plan: "pro", seats: 10 } });
    const verifier = seen.find((s) => s.path === "/api/v1/licenses/activate")!.codeVerifier as string;
    expect(verifier.length).toBeGreaterThan(40);
    expect((await api("/license/connect/complete", { method: "POST", json: { code: "good-code", state } })).status).toBe(400);
  });

  it("is left out of backups and restores, so a restore never changes the license", async () => {
    const { createBackup, readBackup } = await import("../../src/lib/backup.js");
    const { mkdtemp, rm } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const dir = await mkdtemp(join(tmpdir(), "sinkur-lic-backup-"));
    try {
      const b = await createBackup(db, tenantId, { dir });
      expect(b.tables.commercial_license).toBeUndefined();
      expect((await readBackup(b.path)).data.has("commercial_license")).toBe(false);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
