import { describe, it, expect } from "vitest";

const base = process.env.API_URL ?? "http://127.0.0.1:3001";
const tenantId = process.env.DEV_TENANT_ID;
const run = Boolean(tenantId && process.env.RUN_INTEGRATION_TESTS);

const dispatcherHeaders = {
  "content-type": "application/json",
  "x-clerk-user-id": process.env.DEV_CLERK_USER_ID ?? "user_bootstrap_admin",
  "x-role": "dispatcher",
};

describe.runIf(run)("scenario 2 pay cash", () => {
  it("marks issued invoice paid after cash collection", async () => {
    const resCustomer = await fetch(`${base}/v1/tenants/${tenantId}/customers`, {
      method: "POST",
      headers: dispatcherHeaders,
      body: JSON.stringify({
        name: "Pay Path Customer",
        property: { line1: "8 Pay Rd", city: "A", state: "ST", postal: "22222" },
      }),
    });
    const customer = (await resCustomer.json()) as { id: string };
    const jobRes = await fetch(`${base}/v1/tenants/${tenantId}/jobs`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `pay-job-${Date.now()}` },
      body: JSON.stringify({ customerId: customer.id, type: "service_call" }),
    });
    const job = (await jobRes.json()) as { id: string };
    const techId = process.env.DEV_TECHNICIAN_CLERK_USER_ID ?? "tech_pilot_1";
    await fetch(`${base}/v1/tenants/${tenantId}/jobs/${job.id}/schedule`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `pay-sched-${job.id}` },
      body: JSON.stringify({ technicianClerkUserId: techId }),
    });
    for (const t of ["en_route", "on_site", "complete"] as const) {
      await fetch(`${base}/v1/tenants/${tenantId}/jobs/${job.id}/transitions`, {
        method: "POST",
        headers: { ...dispatcherHeaders, "idempotency-key": `pay-${t}-${job.id}` },
        body: JSON.stringify({ transition: t }),
      });
    }
    const draftRes = await fetch(`${base}/v1/tenants/${tenantId}/invoices/draft`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `pay-draft-${job.id}` },
      body: JSON.stringify({ jobId: job.id, lines: [{ description: "Performed", amountCents: 9900 }] }),
    });
    const draft = (await draftRes.json()) as { id: string };
    await fetch(`${base}/v1/tenants/${tenantId}/invoices/${draft.id}/issue`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `pay-issue-${draft.id}` },
      body: JSON.stringify({}),
    });

    const payRes = await fetch(`${base}/v1/tenants/${tenantId}/payments`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `pay-cash-${draft.id}` },
      body: JSON.stringify({
        invoiceId: draft.id,
        method: "cash",
        receiptReference: `receipt-${draft.id}`,
        amountCents: 9900,
      }),
    });
    expect(payRes.status).toBe(201);

    const inv = await fetch(`${base}/v1/tenants/${tenantId}/invoices/${draft.id}`, {
      headers: dispatcherHeaders,
    });
    const invoice = (await inv.json()) as { status: string };
    expect(invoice.status).toBe("paid");
  });
});