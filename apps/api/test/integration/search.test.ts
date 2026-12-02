import { describe, it, expect } from "vitest";

const base = process.env.API_URL ?? "http://127.0.0.1:3001";
const tenantId = process.env.DEV_TENANT_ID;
const run = Boolean(tenantId && process.env.RUN_INTEGRATION_TESTS);

const headers = {
  "x-clerk-user-id": process.env.DEV_CLERK_USER_ID ?? "user_bootstrap_admin",
  "x-role": "dispatcher",
};

describe.runIf(run)("search v1", () => {
  it("finds customer by name", async () => {
    const unique = `SearchUnique${Date.now()}`;
    await fetch(`${base}/v1/tenants/${tenantId}/customers`, {
      method: "POST",
      headers: { ...headers, "content-type": "application/json" },
      body: JSON.stringify({
        name: unique,
        property: { line1: "1 Search", city: "S", state: "ST", postal: "33333" },
      }),
    });

    const res = await fetch(`${base}/v1/tenants/${tenantId}/search?q=${encodeURIComponent(unique)}`, {
      headers,
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { customers: { name: string }[] };
    expect(body.customers.some((c) => c.name === unique)).toBe(true);
  });
});