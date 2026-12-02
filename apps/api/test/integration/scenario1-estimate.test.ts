import { describe, it, expect, beforeAll } from "vitest";

const base = process.env.API_URL ?? "http://127.0.0.1:3001";
const tenantId = process.env.DEV_TENANT_ID;
const dispatcherHeaders = {
  "content-type": "application/json",
  "x-clerk-user-id": process.env.DEV_CLERK_USER_ID ?? "user_bootstrap_admin",
  "x-role": "dispatcher",
};

const runIntegration = Boolean(tenantId && process.env.RUN_INTEGRATION_TESTS);

describe.runIf(runIntegration)("scenario 1 thin estimate path", () => {
  beforeAll(async () => {
    const health = await fetch(`${base}/health`);
    expect(health.ok).toBe(true);
  });

  it("approved estimate opens job and invoice", async () => {
    const resCustomer = await fetch(`${base}/v1/tenants/${tenantId}/customers`, {
      method: "POST",
      headers: dispatcherHeaders,
      body: JSON.stringify({
        name: "Estimate Scenario Customer",
        property: { line1: "3 Est Rd", city: "Anytown", state: "ST", postal: "00002" },
      }),
    });
    expect(resCustomer.status).toBe(201);
    const customer = (await resCustomer.json()) as { id: string; defaultPropertyId: string | null };

    const tag = Date.now();
    let res = await fetch(`${base}/v1/tenants/${tenantId}/estimates`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `est-${tag}` },
      body: JSON.stringify({
        customerId: customer.id,
        propertyId: customer.defaultPropertyId ?? undefined,
        totalCents: 12500,
      }),
    });
    expect(res.status).toBe(201);
    const draft = (await res.json()) as { estimateId: string; status: string };
    expect(draft.status).toBe("draft");

    res = await fetch(`${base}/v1/tenants/${tenantId}/estimates/${draft.estimateId}/send`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `est-send-${tag}` },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(200);

    res = await fetch(`${base}/v1/tenants/${tenantId}/estimates/${draft.estimateId}/approve`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `est-approve-${tag}` },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(200);
    const estimate = (await res.json()) as { jobId: string; status: string };
    expect(estimate.status).toBe("approved");
    expect(estimate.jobId).toBeTruthy();

    const techId = process.env.DEV_TECHNICIAN_CLERK_USER_ID ?? "tech_pilot_1";
    res = await fetch(`${base}/v1/tenants/${tenantId}/jobs/${estimate.jobId}/schedule`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `sched-est-${estimate.jobId}` },
      body: JSON.stringify({ technicianClerkUserId: techId }),
    });
    expect(res.status).toBe(200);

    for (const transition of ["en_route", "on_site", "complete"] as const) {
      res = await fetch(`${base}/v1/tenants/${tenantId}/jobs/${estimate.jobId}/transitions`, {
        method: "POST",
        headers: {
          ...dispatcherHeaders,
          "idempotency-key": `${transition}-est-${estimate.jobId}`,
        },
        body: JSON.stringify({ transition }),
      });
      expect(res.status).toBe(200);
    }

    res = await fetch(`${base}/v1/tenants/${tenantId}/invoices/draft`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `draft-est-${estimate.jobId}` },
      body: JSON.stringify({ jobId: estimate.jobId }),
    });
    expect(res.status).toBe(201);
    const inv = (await res.json()) as { id: string };

    res = await fetch(`${base}/v1/tenants/${tenantId}/invoices/${inv.id}/issue`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `issue-est-${inv.id}` },
      body: JSON.stringify({}),
    });
    expect(res.status).toBe(200);
    const issued = (await res.json()) as { status: string };
    expect(issued.status).toBe("issued");
  });
});