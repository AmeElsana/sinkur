import { readFileSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import Fastify from "fastify";
import { sql } from "drizzle-orm";
import { createDb, type Db } from "@sinkur/db";
import { it, expect, vi } from "vitest";
import { registerTenantAuth } from "../../src/plugins/tenant-auth.js";
import { createSession, localSubject } from "../../src/lib/local-auth.js";
import { registerInvitations } from "../../src/routes/v1/invitations.js";

const a = "11111111-1111-4111-8111-111111111111";
const b = "22222222-2222-4222-8222-222222222222";
const root = (tenant: string) => "/v1/tenants/" + tenant + "/visit-invitations";

it.runIf(process.env.RUN_VISIT_TESTS === "1")("isolates and audits invitation access", async () => {
  if (!process.env.DATABASE_URL) loadEnvFile("../../.env");
  const db = createDb(process.env.DATABASE_URL!);
  const app = Fastify();
  vi.stubEnv("SINKUR_AUTH_MODE", "local");
  vi.stubEnv("SINKUR_LAN", "0");
  vi.stubEnv("API_HOST", "127.0.0.1");
  vi.stubEnv("CLERK_SECRET_KEY", "");
  vi.stubEnv("SINKUR_VISIT_PREVIEW", "0");
  try {
    await db.transaction(async tx => {
      // The migration runs against session-local tables, never the office records.
      await tx.execute(sql`create temporary table tenants(id uuid primary key, slug text, name text)`);
      await tx.execute(sql`create temporary table business_profiles(tenant_id uuid, business_name text)`);
      await tx.execute(sql`create temporary table staff_memberships(id uuid, tenant_id uuid, clerk_user_id text, role text, created_at timestamptz)`);
      await tx.execute(sql`create temporary table membership_revocations(id uuid, tenant_id uuid, subject text, revoked_at timestamptz)`);
      const ddl = readFileSync("../../packages/db/migrations/0024_visit_invitations.sql","utf8");
      for (const statement of ddl.split("--> statement-breakpoint")) {
        await tx.execute(sql.raw(statement.replace("CREATE TABLE", "CREATE TEMP TABLE")));
      }
      await tx.execute(sql`insert into tenants(id,slug,name) values (${a},'a','Demo Painters'),(${b},'b','Other')`);
      const connection = tx as unknown as Db;
      const accounts = readFileSync("../../packages/db/migrations/0020_local_accounts.sql","utf8");
      for (const part of accounts.split("--> statement-breakpoint")) {
        const ddl = part.split(");")[0]!.replace("CREATE TABLE IF NOT EXISTS", "CREATE TEMP TABLE");
        await tx.execute(sql.raw(ddl + ");"));
      }
      const tokens = new Map<string, string>();
      for (const [name, tenant, role] of [["office", a, "admin"], ["tech", a, "technician"], ["other", b, "dispatcher"]] as const) {
        const [user] = await tx.execute<{id: string}>(sql`
          insert into pg_temp.local_users(tenant_id,email,display_name,password_hash,role_preset)
          values (${tenant},${name + "@example.test"},${name},'unused',${role === "admin" ? "owner" : role}) returning id`);
        await tx.execute(sql`insert into staff_memberships(tenant_id,clerk_user_id,role)
          values (${tenant},${localSubject(user!.id)}, ${role})`);
        tokens.set(name, (await createSession(connection, tenant, user!.id, undefined)).token);
      }
      app.addHook("onRequest", async req => {
        const token = tokens.get(String(req.headers["x-clerk-user-id"]));
        if (token) req.headers["x-sinkur-session"] = token;
      });
      await registerTenantAuth(app, connection);
      registerInvitations(app, connection);
      const staff = (url: string, actor = "office", method: "POST" | "GET" = "POST") =>
        app.inject({ url, method, headers: { "x-clerk-user-id": actor } });
      const open = (secret: string) => app.inject({ method: "POST", url: "/visit/resolve", payload: { secret } });
      expect((await staff(root(a))).statusCode).toBe(404);
      vi.stubEnv("SINKUR_VISIT_PREVIEW", "1");
      expect((await staff(root(b), "office", "GET")).statusCode).toBe(401);
      expect((await app.inject(root(a))).statusCode).toBe(401);
      const created = await staff(root(a));
      expect(created.statusCode, created.body).toBe(201);
      const { item, secret } = created.json();
      expect(secret).toHaveLength(43);
      expect(Date.parse(item.expiresAt) - Date.parse(item.issuedAt)).toBe(86400000);
      expect((await open(secret)).json()).toEqual({ businessName: "Demo Painters", purpose: "visit_request", expiresAt: item.expiresAt });
      expect((await open("z".repeat(43))).statusCode).toBe(404);
      const revoke = "/" + item.id + "/revoke";
      expect((await staff(root(b), "other", "GET")).json().items).toEqual([]);
      expect((await staff(root(b) + revoke, "other")).statusCode).toBe(404);
      expect((await staff(root(a), "tech")).statusCode).toBe(403);
      expect((await staff(root(a), "tech", "GET")).statusCode).toBe(403);
      expect((await staff(root(a) + revoke, "tech")).statusCode).toBe(403);
      expect((await open(secret)).statusCode).toBe(200);
      const list = await staff(root(a), "office", "GET");
      expect(list.body).not.toContain(secret);
      expect(list.body).not.toContain("digest");
      for (let i = 0; i < 2; i++) expect((await staff(root(a) + revoke)).statusCode).toBe(200);
      expect((await open(secret)).statusCode).toBe(404);
      const audit = await tx.execute(sql`select * from visit_invitation_audit`);
      expect(audit.filter(row => row.denied)).toHaveLength(5);
      expect(audit.filter(row => !row.denied)).toHaveLength(2);
      expect(audit).toContainEqual(expect.objectContaining({tenant_id:b,denied:true}));
      expect(JSON.stringify(audit)).not.toContain(secret);
      const second = (await staff(root(b), "other")).json();
      vi.stubEnv("SINKUR_VISIT_PREVIEW", "0");
      expect((await open(second.secret)).statusCode).toBe(404);
      vi.stubEnv("SINKUR_VISIT_PREVIEW", "1");
      if (process.env.RUN_VISIT_BROWSER === "1") {
        await app.listen({ host: "127.0.0.1", port: Number(process.env.PREVIEW_API_PORT ?? 4311) });
        const result = await promisify(execFile)(process.execPath,
          ["node_modules/@playwright/test/cli.js", "test", "visit-invitations.spec.ts"], {
            cwd: "../web", env: { ...process.env, PLAYWRIGHT_BASE_URL: process.env.PREVIEW_WEB_URL ?? "http://127.0.0.1:4632" },
          }).catch(error => { throw new Error(error.stdout + error.stderr); });
        console.log(result.stdout);
      }
      await tx.execute(sql`update pg_temp.visit_invitations set expires_at = statement_timestamp()`);
      expect((await open(second.secret)).statusCode).toBe(404);
      await tx.execute(sql`alter table pg_temp.visit_invitations drop constraint visit_invitations_purpose_check`);
      await tx.execute(sql`update pg_temp.visit_invitations set purpose = 'other', expires_at = now() + interval '1 day'`);
      expect((await open(second.secret)).statusCode).toBe(404);
    });
  } finally {
    vi.unstubAllEnvs();
    await app.close();
    await db.$client.end();
  }
}, 90000);
