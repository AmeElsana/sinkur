import { describe, it, expect, beforeAll } from "vitest";

const base = process.env.API_URL ?? "http://127.0.0.1:3001";
const tenantId = process.env.DEV_TENANT_ID;
const run = Boolean(tenantId && process.env.RUN_INTEGRATION_TESTS);

const dispatcherHeaders = {
  "content-type": "application/json",
  "x-clerk-user-id": process.env.DEV_CLERK_USER_ID ?? "user_bootstrap_admin",
  "x-role": "dispatcher",
};

const techHeaders = {
  "content-type": "application/json",
  "x-clerk-user-id": process.env.DEV_TECHNICIAN_CLERK_USER_ID ?? "tech_pilot_1",
  "x-role": "technician",
};

describe.runIf(run)("today workspace", () => {
  beforeAll(async () => {
    const health = await fetch(`${base}/health`);
    expect(health.ok).toBe(true);
  });

  it("returns visits, followups, and activeJobs for dispatchers", async () => {
    const res = await fetch(`${base}/v1/tenants/${tenantId}/today`, { headers: dispatcherHeaders });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      visits: unknown[];
      followups: unknown[];
      activeJobs: unknown[];
    };
    expect(Array.isArray(body.visits)).toBe(true);
    expect(Array.isArray(body.followups)).toBe(true);
    expect(Array.isArray(body.activeJobs)).toBe(true);
  });

  it("denies technicians", async () => {
    const res = await fetch(`${base}/v1/tenants/${tenantId}/today`, { headers: techHeaders });
    expect(res.status).toBe(403);
  });

  it("lists new unscheduled jobs in followups then moves them after schedule", async () => {
    const tag = Date.now();
    const customerRes = await fetch(`${base}/v1/tenants/${tenantId}/customers`, {
      method: "POST",
      headers: dispatcherHeaders,
      body: JSON.stringify({
        name: `Today test ${tag}`,
        property: { line1: "9 Test Ln", city: "Arlington", state: "VA", postal: "22201" },
      }),
    });
    expect(customerRes.status).toBe(201);
    const customer = (await customerRes.json()) as { id: string };

    const jobRes = await fetch(`${base}/v1/tenants/${tenantId}/jobs`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `today-job-${tag}` },
      body: JSON.stringify({ customerId: customer.id, type: "service_call" }),
    });
    expect(jobRes.status).toBe(201);
    const job = (await jobRes.json()) as { id: string };

    let todayRes = await fetch(`${base}/v1/tenants/${tenantId}/today`, { headers: dispatcherHeaders });
    let today = (await todayRes.json()) as {
      followups: { id: string }[];
      visits: { id: string; at: string | null }[];
    };
    expect(today.followups.some((f) => f.id === job.id)).toBe(true);

    const visitAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    // Each run leaves a scheduled visit, so use an independent fixture calendar.
    const techId = `today-tech-${tag}`;
    const schedRes = await fetch(`${base}/v1/tenants/${tenantId}/jobs/${job.id}/schedule`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `today-sched-${job.id}` },
      body: JSON.stringify({ technicianClerkUserId: techId, scheduledAt: visitAt }),
    });
    expect(schedRes.status).toBe(200);

    todayRes = await fetch(`${base}/v1/tenants/${tenantId}/today`, { headers: dispatcherHeaders });
    today = await todayRes.json();
    expect(today.followups.some((f) => f.id === job.id)).toBe(false);
    const visit = today.visits.find((v) => v.id === job.id);
    expect(visit).toBeTruthy();
    expect(visit!.at).toBeTruthy();
  });

  it("rejects invalid visit time", async () => {
    const tag = Date.now();
    const customerRes = await fetch(`${base}/v1/tenants/${tenantId}/customers`, {
      method: "POST",
      headers: dispatcherHeaders,
      body: JSON.stringify({
        name: `Bad time ${tag}`,
        property: { line1: "1 Bad", city: "X", state: "VA", postal: "11111" },
      }),
    });
    const customer = (await customerRes.json()) as { id: string };
    const jobRes = await fetch(`${base}/v1/tenants/${tenantId}/jobs`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `badtime-job-${tag}` },
      body: JSON.stringify({ customerId: customer.id, type: "service_call" }),
    });
    const job = (await jobRes.json()) as { id: string };
    const techId = process.env.DEV_TECHNICIAN_CLERK_USER_ID ?? "tech_pilot_1";

    const res = await fetch(`${base}/v1/tenants/${tenantId}/jobs/${job.id}/schedule`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `badtime-${job.id}` },
      body: JSON.stringify({ technicianClerkUserId: techId, scheduledAt: "not-a-date" }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error?: string };
    expect(body.error).toBe("invalid_visit_time");
  });
});
