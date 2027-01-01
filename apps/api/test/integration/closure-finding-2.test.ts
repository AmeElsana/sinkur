import { describe, it, expect, beforeAll } from "vitest";

const base = process.env.API_URL ?? "http://127.0.0.1:3001";
const tenantId = process.env.DEV_TENANT_ID;
const run = Boolean(tenantId && process.env.RUN_INTEGRATION_TESTS);

const adminHeaders = {
  "content-type": "application/json",
  "x-clerk-user-id": process.env.DEV_CLERK_USER_ID ?? "user_bootstrap_admin",
  "x-role": "admin",
};

const dispatcherHeaders = {
  "content-type": "application/json",
  "x-clerk-user-id": process.env.DEV_CLERK_USER_ID ?? "user_bootstrap_admin",
  "x-role": "dispatcher",
};

describe.runIf(run)("closure finding 2 — orphan settlement reconcile gate", () => {
  let invoiceId: string;
  const processorRef = `pi_test_orphan_${Date.now()}`;

  beforeAll(async () => {
    process.env.ALLOW_PAYMENT_SANDBOX_SEED = "1";
    const health = await fetch(`${base}/health`);
    expect(health.ok).toBe(true);

    const customerRes = await fetch(`${base}/v1/tenants/${tenantId}/customers`, {
      method: "POST",
      headers: dispatcherHeaders,
      body: JSON.stringify({
        name: "Closure 2 Customer",
        property: { line1: "9 Pay St", city: "Paytown", state: "ST", postal: "99999" },
      }),
    });
    const customer = (await customerRes.json()) as { id: string };
    const jobRes = await fetch(`${base}/v1/tenants/${tenantId}/jobs`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `closure2-job-${Date.now()}` },
      body: JSON.stringify({ customerId: customer.id, type: "service_call" }),
    });
    const job = (await jobRes.json()) as { id: string };
    const techId = process.env.DEV_TECHNICIAN_CLERK_USER_ID ?? "tech_pilot_1";

    for (const [transition, extra] of [
      ["schedule", { technicianClerkUserId: techId }],
      ["en_route", {}],
      ["on_site", {}],
      ["complete", {}],
    ] as const) {
      const url =
        transition === "schedule"
          ? `${base}/v1/tenants/${tenantId}/jobs/${job.id}/schedule`
          : `${base}/v1/tenants/${tenantId}/jobs/${job.id}/transitions`;
      await fetch(url, {
        method: "POST",
        headers: { ...dispatcherHeaders, "idempotency-key": `c2-${transition}-${job.id}` },
        body: JSON.stringify(
          transition === "schedule" ? extra : { transition },
        ),
      });
    }

    const draftRes = await fetch(`${base}/v1/tenants/${tenantId}/invoices/draft`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `c2-draft-${job.id}` },
      body: JSON.stringify({ jobId: job.id }),
    });
    const draft = (await draftRes.json()) as { id: string };
    invoiceId = draft.id;

    await fetch(`${base}/v1/tenants/${tenantId}/invoices/${invoiceId}/issue`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `c2-issue-${invoiceId}` },
      body: JSON.stringify({}),
    });
  });

  it("blocks collection until orphan settlement is reconciled", async () => {
    const seed = await fetch(`${base}/v1/tenants/${tenantId}/payments/sandbox/settlements`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({
        processorReference: processorRef,
        invoiceId,
        amountCents: 5000,
      }),
    });
    expect(seed.status).toBe(201);

    const blocked = await fetch(`${base}/v1/tenants/${tenantId}/payments`, {
      method: "POST",
      headers: { ...dispatcherHeaders, "idempotency-key": `c2-pay-blocked-${invoiceId}` },
      body: JSON.stringify({
        invoiceId,
        method: "cash",
        receiptReference: "cash-should-not-run",
        amountCents: 5000,
      }),
    });
    expect(blocked.status).toBe(409);
    const blockedBody = (await blocked.json()) as { error?: string };
    expect(blockedBody.error).toBe("reconcile_required");

    const mismatch = await fetch(`${base}/v1/tenants/${tenantId}/payments/reconcile`, {
      method: "POST",
      headers: adminHeaders,
      body: JSON.stringify({ processorReference: processorRef, invoiceId: crypto.randomUUID() }),
    });
    expect(mismatch.status).toBe(409);
    expect(await mismatch.json()).toMatchObject({ error: "settlement_invoice_mismatch" });

    const reconcile = await fetch(`${base}/v1/tenants/${tenantId}/payments/reconcile`, {
      method: "POST",
      headers: { ...adminHeaders, "idempotency-key": `c2-reconcile-${processorRef}` },
      body: JSON.stringify({ processorReference: processorRef, invoiceId }),
    });
    expect(reconcile.status).toBe(200);

    const reconcileDup = await fetch(`${base}/v1/tenants/${tenantId}/payments/reconcile`, {
      method: "POST",
      headers: { ...adminHeaders, "idempotency-key": `c2-reconcile-dup-${processorRef}` },
      body: JSON.stringify({ processorReference: processorRef, invoiceId }),
    });
    expect(reconcileDup.status).toBe(409);
    const dupBody = (await reconcileDup.json()) as { error?: string };
    expect(dupBody.error).toBe("already_reconciled");
  });
});
