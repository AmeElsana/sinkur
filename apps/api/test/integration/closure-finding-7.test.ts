import { describe, it, expect, beforeAll } from "vitest";

const base = process.env.API_URL ?? "http://127.0.0.1:3001";
const tenantId = process.env.DEV_TENANT_ID;
const run = Boolean(tenantId && process.env.RUN_INTEGRATION_TESTS);

const dispatcherHeaders = {
  "content-type": "application/json",
  "x-clerk-user-id": process.env.DEV_CLERK_USER_ID ?? "user_bootstrap_admin",
  "x-role": "dispatcher",
};

describe.runIf(run)("closure finding 7 — duplicate cash receipt", () => {
  let invoiceId: string;
  const receipt = `cash-dup-${Date.now()}`;

  beforeAll(async () => {
    const customerRes = await fetch(`${base}/v1/tenants/${tenantId}/customers`, {
      method: "POST",
      headers: dispatcherHeaders,
      body: JSON.stringify({
        name: "Cash Dup Customer",
        property: { line1: "1 Cash Ln", city: "A", state: "ST", postal: "11111" },
      }),
    });
    const customer = (await customerRes.json()) as { id: string };
    const jobRes = await fetch(`${base}/v1/tenants/${tenantId}/jobs`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `f7-job-${Date.now()}` },
      body: JSON.stringify({ customerId: customer.id, type: "service_call" }),
    });
    const job = (await jobRes.json()) as { id: string };
    const techId = process.env.DEV_TECHNICIAN_CLERK_USER_ID ?? "tech_pilot_1";
    await fetch(`${base}/v1/tenants/${tenantId}/jobs/${job.id}/schedule`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `f7-sched-${job.id}` },
      body: JSON.stringify({ technicianClerkUserId: techId }),
    });
    for (const transition of ["en_route", "on_site", "complete"] as const) {
      await fetch(`${base}/v1/tenants/${tenantId}/jobs/${job.id}/transitions`, {
        method: "POST",
        headers: { ...dispatcherHeaders, "idempotency-key": `f7-${transition}-${job.id}` },
        body: JSON.stringify({ transition }),
      });
    }
    const draftRes = await fetch(`${base}/v1/tenants/${tenantId}/invoices/draft`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `f7-draft-${job.id}` },
      body: JSON.stringify({ jobId: job.id, lines: [{ description: "Service", amountCents: 7500 }] }),
    });
    const draft = (await draftRes.json()) as { id: string };
    invoiceId = draft.id;
    await fetch(`${base}/v1/tenants/${tenantId}/invoices/${invoiceId}/issue`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `f7-issue-${invoiceId}` },
      body: JSON.stringify({}),
    });
  });

  it("conflicts on duplicate receipt reference", async () => {
    let res = await fetch(`${base}/v1/tenants/${tenantId}/payments`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `f7-pay-1-${receipt}` },
      body: JSON.stringify({
        invoiceId,
        method: "cash",
        receiptReference: receipt,
        amountCents: 7500,
      }),
    });
    expect(res.status).toBe(201);

    res = await fetch(`${base}/v1/tenants/${tenantId}/payments`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `f7-pay-2-${receipt}` },
      body: JSON.stringify({
        invoiceId,
        method: "cash",
        receiptReference: receipt,
        amountCents: 7500,
      }),
    });
    expect(res.status).toBe(409);
    const body = (await res.json()) as { error?: string };
    expect(body.error).toBe("duplicate_receipt");
  });

  it("technician posting the same receipt also conflicts", async () => {
    const techId = process.env.DEV_TECHNICIAN_CLERK_USER_ID ?? "tech_pilot_1";
    const techHeaders = {
      "content-type": "application/json",
      "x-clerk-user-id": techId,
      "x-role": "technician",
    };
    const tag = Date.now();
    const customerRes = await fetch(`${base}/v1/tenants/${tenantId}/customers`, {
      method: "POST",
      headers: dispatcherHeaders,
      body: JSON.stringify({
        name: `Tech collect ${tag}`,
        property: { line1: "2 Field Rd", city: "A", state: "ST", postal: "22222" },
      }),
    });
    const customer = (await customerRes.json()) as { id: string };
    const jobRes = await fetch(`${base}/v1/tenants/${tenantId}/jobs`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `f7-tech-job-${tag}` },
      body: JSON.stringify({ customerId: customer.id, type: "service_call" }),
    });
    const job = (await jobRes.json()) as { id: string };
    await fetch(`${base}/v1/tenants/${tenantId}/jobs/${job.id}/schedule`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `f7-tech-sched-${job.id}` },
      body: JSON.stringify({ technicianClerkUserId: techId }),
    });
    for (const transition of ["en_route", "on_site", "complete"] as const) {
      await fetch(`${base}/v1/tenants/${tenantId}/jobs/${job.id}/transitions`, {
        method: "POST",
        headers: { ...dispatcherHeaders, "idempotency-key": `f7-tech-${transition}-${job.id}` },
        body: JSON.stringify({ transition }),
      });
    }
    const draftRes = await fetch(`${base}/v1/tenants/${tenantId}/invoices/draft`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `f7-tech-draft-${job.id}` },
      body: JSON.stringify({ jobId: job.id, lines: [{ description: "Field", amountCents: 5000 }] }),
    });
    const draft = (await draftRes.json()) as { id: string };
    await fetch(`${base}/v1/tenants/${tenantId}/invoices/${draft.id}/issue`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `f7-tech-issue-${draft.id}` },
      body: JSON.stringify({}),
    });

    const receipt2 = `cash-dup-tech-${tag}`;
    let res = await fetch(`${base}/v1/tenants/${tenantId}/payments`, {
      method: "POST",
      headers: { ...techHeaders, "idempotency-key": `f7-tech-1-${receipt2}` },
      body: JSON.stringify({
        invoiceId: draft.id,
        method: "cash",
        receiptReference: receipt2,
        amountCents: 5000,
      }),
    });
    expect(res.status).toBe(201);

    res = await fetch(`${base}/v1/tenants/${tenantId}/payments`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `f7-tech-2-${receipt2}` },
      body: JSON.stringify({
        invoiceId: draft.id,
        method: "cash",
        receiptReference: receipt2,
        amountCents: 5000,
      }),
    });
    expect(res.status).toBe(409);
  });
});