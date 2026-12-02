import { describe, it, expect, beforeAll } from "vitest";

const base = process.env.API_URL ?? "http://127.0.0.1:3001";
const tenantId = process.env.DEV_TENANT_ID;
const dispatcherHeaders = {
  "content-type": "application/json",
  "x-clerk-user-id": process.env.DEV_CLERK_USER_ID ?? "user_bootstrap_admin",
  "x-role": "dispatcher",
};

const runIntegration = Boolean(tenantId && process.env.RUN_INTEGRATION_TESTS);

async function completeJob(jobId: string) {
  const techId = process.env.DEV_TECHNICIAN_CLERK_USER_ID ?? "tech_pilot_1";

  let res = await fetch(`${base}/v1/tenants/${tenantId}/jobs/${jobId}/schedule`, {
    method: "POST",
    headers: { ...dispatcherHeaders, "idempotency-key": `sched-bill-${jobId}` },
    body: JSON.stringify({ technicianClerkUserId: techId }),
  });
  expect(res.status).toBe(200);

  for (const transition of ["en_route", "on_site"] as const) {
    res = await fetch(`${base}/v1/tenants/${tenantId}/jobs/${jobId}/transitions`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `${transition}-bill-${jobId}` },
      body: JSON.stringify({ transition }),
    });
    expect(res.status).toBe(200);
  }

  res = await fetch(`${base}/v1/tenants/${tenantId}/jobs/${jobId}/decline-additional-scope`, {
    method: "POST",
    headers: { ...dispatcherHeaders, "idempotency-key": `decline-bill-${jobId}` },
    body: JSON.stringify({
      lines: [{ description: "Unapproved panel swap", reason: "Customer declined" }],
    }),
  });
  expect(res.status).toBe(200);

  res = await fetch(`${base}/v1/tenants/${tenantId}/jobs/${jobId}/transitions`, {
    method: "POST",
    headers: { ...dispatcherHeaders, "idempotency-key": `complete-bill-${jobId}` },
    body: JSON.stringify({ transition: "complete" }),
  });
  expect(res.status).toBe(200);

  res = await fetch(`${base}/v1/tenants/${tenantId}/jobs/${jobId}`, {
    headers: dispatcherHeaders,
  });
  const job = (await res.json()) as { status: string };
  expect(job.status).toBe("completed");
}

describe.runIf(runIntegration)("scenario 2 through invoice", () => {
  let customerId: string;
  let jobId: string;

  beforeAll(async () => {
    const health = await fetch(`${base}/health`);
    expect(health.ok).toBe(true);
  });

  it("creates customer and completes billing path", async () => {
    let res = await fetch(`${base}/v1/tenants/${tenantId}/customers`, {
      method: "POST",
      headers: dispatcherHeaders,
      body: JSON.stringify({
        name: "Billing Scenario Customer",
        property: { line1: "2 Main St", city: "Anytown", state: "ST", postal: "00001" },
      }),
    });
    expect(res.status).toBe(201);
    const customerBody = (await res.json()) as { id: string };
    customerId = customerBody.id;

    res = await fetch(`${base}/v1/tenants/${tenantId}/jobs`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `job-bill-${Date.now()}` },
      body: JSON.stringify({ customerId, type: "service_call" }),
    });
    expect(res.status).toBe(201);
    const jobBody = (await res.json()) as { id: string };
    jobId = jobBody.id;

    await completeJob(jobId);

    res = await fetch(`${base}/v1/tenants/${tenantId}/invoices/draft`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `draft-bill-${jobId}` },
      body: JSON.stringify({ jobId }),
    });
    expect(res.status).toBe(201);
    const draft = (await res.json()) as { id: string; status: string };
    expect(draft.status).toBe("draft");

    res = await fetch(`${base}/v1/tenants/${tenantId}/invoices/draft`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `draft2-bill-${jobId}` },
      body: JSON.stringify({ jobId }),
    });
    expect(res.status).toBe(409);

    res = await fetch(`${base}/v1/tenants/${tenantId}/invoices/${draft.id}/issue`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `issue-bill-${draft.id}` },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(200);
    const issued = (await res.json()) as { status: string };
    expect(issued.status).toBe("issued");

    res = await fetch(`${base}/v1/tenants/${tenantId}/invoices/${draft.id}`, {
      headers: dispatcherHeaders,
    });
    const invoice = (await res.json()) as { status: string; lines: { description: string }[] };
    expect(invoice.status).toBe("issued");
    expect(invoice.lines.length).toBeGreaterThan(0);
    expect(customerId).toBeTruthy();
  });
});