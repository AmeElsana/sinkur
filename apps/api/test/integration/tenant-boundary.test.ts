import Fastify from "fastify";
import type { Db } from "@sinkur/db";
import { afterEach, expect, it, vi } from "vitest";
import { registerTenantAuth } from "../../src/plugins/tenant-auth.js";

afterEach(() => { vi.unstubAllEnvs(); });

it("protects tenant routes by matched route and preserves sign-in access", async () => {
  vi.stubEnv("SINKUR_AUTH_MODE", "local");
  const app = Fastify();
  // Anonymous requests must stop before accessing storage.
  await registerTenantAuth(app, {} as Db);
  app.get("/v1/tenants/:tenantId/profile", async () => "private");
  app.get("/v1/tenants/:tenantId/auth/status", async () => "public");
  try {
    expect((await app.inject("/v1/tenants/acme/auth/status?check=1")).statusCode).toBe(200);
    expect((await app.inject("/v1/tenants/%61cme/profile")).statusCode).toBe(401);
    vi.stubEnv("SINKUR_AUTH_MODE", "dev");
    vi.stubEnv("CLERK_SECRET_KEY", "");
    const url = "/v1/tenants/acme/profile";
    expect((await app.inject({ url, headers: { authorization: "Bearer invalid" } })).statusCode).toBe(401);
    vi.stubEnv("CLERK_SECRET_KEY", "test");
    expect((await app.inject({ url, headers: { "x-clerk-user-id": "dev" } })).statusCode).toBe(401);
  } finally {
    await app.close();
  }
});
