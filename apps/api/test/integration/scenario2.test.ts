import { describe, it, expect, beforeAll } from "vitest";

const base = process.env.API_URL ?? "http://127.0.0.1:3001";
const tenantId = process.env.DEV_TENANT_ID;
const dispatcherHeaders = {
  "content-type": "application/json",
  "x-clerk-user-id": process.env.DEV_CLERK_USER_ID ?? "user_bootstrap_admin",
  "x-role": "dispatcher",
};

const runIntegration = Boolean(tenantId && process.env.RUN_INTEGRATION_TESTS);

describe.runIf(runIntegration)("scenario 2 through complete", () => {
  let customerId: string;
  let jobId: string;

  beforeAll(async () => {
    const health = await fetch(`${base}/health`);
    expect(health.ok).toBe(true);
  });

  it("creates customer", async () => {
    const res = await fetch(`${base}/v1/tenants/${tenantId}/customers`, {
      method: "POST",
      headers: dispatcherHeaders,
      body: JSON.stringify({
        name: "Integration Customer",
        property: { line1: "1 Main St", city: "Anytown", state: "ST", postal: "00000" },
      }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { id: string };
    customerId = body.id;
  });

  it("opens job", async () => {
    const res = await fetch(`${base}/v1/tenants/${tenantId}/jobs`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `job-${Date.now()}` },
      body: JSON.stringify({ customerId, type: "service_call" }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { id: string; status: string };
    jobId = body.id;
    expect(body.status).toBe("unscheduled");
  });

  it("schedules and completes job", async () => {
    const techId = process.env.DEV_TECHNICIAN_CLERK_USER_ID ?? "tech_pilot_1";

    let res = await fetch(`${base}/v1/tenants/${tenantId}/jobs/${jobId}/schedule`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `sched-${jobId}` },
      body: JSON.stringify({ technicianClerkUserId: techId }),
    });
    expect(res.status).toBe(200);

    const steps = ["en_route", "on_site", "complete"] as const;
    for (const transition of steps) {
      res = await fetch(`${base}/v1/tenants/${tenantId}/jobs/${jobId}/transitions`, {
        method: "POST",
        headers: {
          ...dispatcherHeaders,
          "idempotency-key": `${transition}-${jobId}`,
        },
        body: JSON.stringify({ transition }),
      });
      expect(res.status).toBe(200);
    }

    res = await fetch(`${base}/v1/tenants/${tenantId}/jobs/${jobId}`, {
      headers: dispatcherHeaders,
    });
    const job = (await res.json()) as { status: string };
    expect(job.status).toBe("completed");
  });
});