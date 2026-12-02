import { describe, it, expect, beforeAll } from "vitest";

const base = process.env.API_URL ?? "http://127.0.0.1:3001";
const tenantId = process.env.DEV_TENANT_ID;
const run = Boolean(tenantId && process.env.RUN_INTEGRATION_TESTS);

const adminHeaders = {
  "content-type": "application/json",
  "x-clerk-user-id": process.env.DEV_CLERK_USER_ID ?? "user_bootstrap_admin",
  "x-role": "admin",
};

describe.runIf(run)("closure finding 1 — revocation overrides snapshot grant", () => {
  it("denies API access after membership revoke while row remains in staff_memberships", async () => {
    const probeClerkId = `user_closure_1_${Date.now()}`;
    const health = await fetch(`${base}/health`);
    expect(health.ok).toBe(true);

    const grant = await fetch(`${base}/v1/tenants/${tenantId}/memberships/sandbox/grant`, {
      method: "POST",
      headers: { ...adminHeaders, "content-type": "application/json" },
      body: JSON.stringify({ clerkUserId: probeClerkId, role: "technician" }),
    });
    expect(grant.status).toBe(201);

    const probeHeaders = {
      "content-type": "application/json",
      "x-clerk-user-id": probeClerkId,
      "x-role": "technician",
    };

    const resOk = await fetch(`${base}/v1/tenants/${tenantId}/jobs`, { headers: probeHeaders });
    expect(resOk.status).toBe(200);

    const revoke = await fetch(`${base}/v1/tenants/${tenantId}/memberships/revoke`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({ clerkUserId: probeClerkId }),
    });
    expect(revoke.status).toBe(201);

    const resDenied = await fetch(`${base}/v1/tenants/${tenantId}/jobs`, { headers: probeHeaders });
    expect(resDenied.status).toBe(403);
    const body = (await resDenied.json()) as { error?: string };
    expect(body.error).toBe("membership_revoked");

    const adminStill = await fetch(`${base}/v1/tenants/${tenantId}/jobs`, { headers: adminHeaders });
    expect(adminStill.status).toBe(200);
  });
});