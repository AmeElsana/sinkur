import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { randomUUID } from "node:crypto";
import { createDb, staffMemberships, tenants, invoices } from "@sinkur/db";
import { eq } from "drizzle-orm";

// Runs in its own throwaway tenant: numbering and the proposal policy are tenant-wide and other suites run in parallel.
const base = process.env.API_URL ?? "http://127.0.0.1:3001";
const enabled = Boolean(process.env.DEV_TENANT_ID && process.env.RUN_INTEGRATION_TESTS && process.env.DATABASE_URL);
const admin = "wf_owner_" + randomUUID().slice(0, 8);
const dispatcher = "wf_dispatch_" + randomUUID().slice(0, 8);
const tech = "wf_tech_" + randomUUID().slice(0, 8);
let tenantId = "";
let db: ReturnType<typeof createDb>;

async function api(path: string, init: { method?: string; json?: unknown; as?: string } = {}) {
  const method = init.method ?? "GET";
  const res = await fetch(`${base}/v1/tenants/${tenantId}${path}`, { method, headers: { "content-type": "application/json", "x-clerk-user-id": init.as ?? admin, "idempotency-key": randomUUID() }, body: init.json !== undefined ? JSON.stringify(init.json) : method === "GET" ? undefined : "{}" });
  return { status: res.status, body: (await res.json().catch(() => ({}))) as any };
}
// Concurrent billing fixtures must reserve distinct slots for the same technician.
let nextSlot = Date.UTC(2040, 0, 1);
async function completedJob(customerId: string) {
  const scheduledAt = new Date(nextSlot).toISOString();
  nextSlot += 3600000;
  const j = await api("/jobs", { method: "POST", json: { customerId, type: "service_call" } });
  expect(j.status).toBe(201);
  const id = j.body.id as string;
  expect((await api(`/jobs/${id}/schedule`, { method: "POST", json: { technicianClerkUserId: tech, scheduledAt } })).status).toBe(200);
  for (const transition of ["en_route", "on_site", "complete"]) expect((await api(`/jobs/${id}/transitions`, { method: "POST", json: { transition } })).status).toBe(200);
  return id;
}
async function draft(jobId: string, cents: number[]) {
  const r = await api("/invoices/draft", { method: "POST", json: { jobId, lines: cents.map((c, i) => ({ description: `Line ${i + 1}`, amountCents: c })) } });
  expect(r.status).toBe(201);
  return r.body.id as string;
}

describe.runIf(enabled)("workforce and financial controls", () => {
  let customerId = "";
  beforeAll(async () => {
    db = createDb(process.env.DATABASE_URL!);
    const [t] = await db.insert(tenants).values({ slug: "wf-test-" + randomUUID().slice(0, 12), name: "Fictional Workforce Test Co" }).returning();
    tenantId = t!.id;
    await db.insert(staffMemberships).values([{ tenantId, clerkUserId: admin, role: "admin" }, { tenantId, clerkUserId: dispatcher, role: "dispatcher" }, { tenantId, clerkUserId: tech, role: "technician" }]);
    await api("/profile", { method: "PUT", json: { businessName: "Fictional Workforce Test Co", trades: ["painting"], teamSize: "2-5" } });
    const c = await api("/customers", { method: "POST", json: { name: "Fictional Threshold Customer" } });
    customerId = c.body.id;
  });
  afterAll(async () => { await (db as unknown as { $client: { end: () => Promise<void> } }).$client.end(); });

  it("numbers invoices only on explicit finalize, sequentially, under concurrency, keeping manual numbers", async () => {
    expect((await api("/invoice-numbering", { method: "PUT", json: { prefix: "FW-", nextNumber: 500, padding: 4 } })).status).toBe(200);
    expect((await api("/invoice-numbering", { method: "PUT", as: dispatcher, json: { nextNumber: 1 } })).status).toBe(403);
    const jobIds = await Promise.all(Array.from({ length: 12 }, () => completedJob(customerId)));
    const drafts = await Promise.all(jobIds.map((j) => draft(j, [10000])));
    // Previews and repeated reads do not consume numbers.
    const preview = await api(`/invoices/${drafts[0]}/preview`);
    expect(preview.body.invoice.numberLabel).toBe("Assigned when finalized");
    expect((await api("/invoice-numbering")).body.nextPreview).toBe("FW-0500");
    // A manual number on one draft is kept; a duplicate manual number is refused.
    expect((await api(`/invoices/${drafts[11]}/number`, { method: "PUT", json: { number: "PAPER-77" } })).body.number).toBe("PAPER-77");
    expect((await api(`/invoices/${drafts[10]}/number`, { method: "PUT", json: { number: "paper-77" } })).status).toBe(409);
    // Someone typed the number the sequence would reach next; the sequence skips it instead of colliding.
    expect((await api(`/invoices/${drafts[10]}/number`, { method: "PUT", json: { number: "FW-0503" } })).status).toBe(200);
    const results = await Promise.all(drafts.map((id) => api(`/invoices/${id}/issue`, { method: "POST" })));
    expect(results.every((r) => r.status === 200)).toBe(true);
    const numbers = results.map((r) => r.body.number as string);
    expect(new Set(numbers).size).toBe(12);
    expect(numbers[11]).toBe("PAPER-77");
    expect(numbers[10]).toBe("FW-0503");
    const sequenced = numbers.slice(0, 10).sort();
    expect(sequenced).toEqual(["FW-0500", "FW-0501", "FW-0502", "FW-0504", "FW-0505", "FW-0506", "FW-0507", "FW-0508", "FW-0509", "FW-0510"]);
    // Finalizing again is refused and does not burn a number; finalized numbers are immutable.
    expect((await api(`/invoices/${drafts[0]}/issue`, { method: "POST" })).status).toBe(409);
    expect((await api(`/invoices/${drafts[0]}/number`, { method: "PUT", json: { number: "X1" } })).status).toBe(409);
    expect((await api("/invoice-numbering")).body.nextPreview).toBe("FW-0511");
    const stored = await db.select({ n: invoices.number, s: invoices.numberSource }).from(invoices).where(eq(invoices.id, drafts[11]!));
    expect(stored[0]).toEqual({ n: "PAPER-77", s: "manual" });
  });

  it("applies a configurable proposal threshold at $349.99, $350.00 and $350.01, including partial invoices", async () => {
    expect((await api("/proposal-policy", { method: "PUT", as: dispatcher, json: { thresholdCents: 35000, mode: "require" } })).status).toBe(403);
    expect((await api("/proposal-policy", { method: "PUT", json: { thresholdCents: 35000, mode: "require" } })).body).toEqual({ thresholdCents: 35000, mode: "require" });
    const outcomes: Record<number, number> = {};
    for (const cents of [34999, 35000, 35001]) {
      const job = await completedJob(customerId);
      const check = (await api(`/jobs/${job}/proposal-check`)).body;
      expect(check.required).toBe(false); // nothing invoiced yet
      const inv = await draft(job, [cents]);
      expect((await api(`/jobs/${job}/proposal-check`)).body.required).toBe(cents > 35000);
      outcomes[cents] = (await api(`/invoices/${inv}/issue`, { method: "POST" })).status;
    }
    expect(outcomes).toEqual({ 34999: 200, 35000: 200, 35001: 409 });
    // Partial billing: a first invoice of $200 is fine, but a second $200 invoice brings the job to $400 and is held.
    const job = await completedJob(customerId);
    const first = await draft(job, [20000]);
    expect((await api(`/invoices/${first}/issue`, { method: "POST" })).status).toBe(200);
    const second = await draft(job, [20000]);
    const held = await api(`/invoices/${second}/issue`, { method: "POST" });
    expect(held.status).toBe(409);
    expect(held.body.error).toBe("proposal_required");
    // A held invoice consumed no number.
    const nextBefore = (await api("/invoice-numbering")).body.nextPreview;
    // Warn mode lets it through with a warning; the policy is the business's choice.
    await api("/proposal-policy", { method: "PUT", json: { thresholdCents: 35000, mode: "warn" } });
    const warned = await api(`/invoices/${second}/issue`, { method: "POST" });
    expect(warned.status).toBe(200);
    expect(warned.body.number).toBe(nextBefore);
    expect(warned.body.warning).toMatch(/proposal threshold/);
    expect((await api("/proposal-policy", { method: "PUT", json: { thresholdCents: null, mode: "off" } })).body.mode).toBe("off");
  });

  it("keeps a directory with specialties, availability, areas and assignment history, and suggests crew", async () => {
    const emp = await api("/directory", { method: "POST", json: { kind: "employee", name: "Jordan Fictional", clerkUserId: tech, trades: ["painting"], specialties: ["drywall"], serviceAreas: ["22003"], availability: { mon: { start: "08:00", end: "16:00" }, sat: null } } });
    expect(emp.status).toBe(201);
    expect(emp.body.profile.assignmentKey).toBe(tech);
    const sub = await api("/directory", { method: "POST", json: { kind: "subcontractor", name: "Pat Fictional", company: "Fictional Floors LLC", trades: ["flooring"], serviceAreas: ["220"] } });
    expect(sub.body.profile.assignmentKey).toBe(`staff:${sub.body.profile.id}`);
    expect((await api("/directory", { method: "POST", json: { kind: "employee", name: "Dup", clerkUserId: tech } })).status).toBe(409);
    expect((await api("/directory", { method: "POST", json: { kind: "robot", name: "x" } })).status).toBe(400);
    expect((await api("/directory", { method: "POST", json: { kind: "employee", name: "x", availability: { mon: { start: "17:00", end: "09:00" } } } })).status).toBe(400);
    expect((await api("/directory", { method: "POST", as: dispatcher, json: { kind: "employee", name: "x" } })).status).toBe(403);
    expect((await api("/directory?kind=subcontractor")).body.items.map((p: { name: string }) => p.name)).toEqual(["Pat Fictional"]);
    expect((await api("/directory?area=22003")).body.items.length).toBe(2);
    // Book the subcontractor on a job; it shows in their history.
    const j = await api("/jobs", { method: "POST", json: { customerId, type: "service_call" } });
    const start = new Date(Date.UTC(2031, 2, 3, 14));
    await api(`/jobs/${j.body.id}/appointments`, { method: "POST", json: { startsAt: start.toISOString(), endsAt: new Date(start.getTime() + 7200_000).toISOString(), technicianClerkUserId: sub.body.profile.assignmentKey } });
    const detail = (await api(`/directory/${sub.body.profile.id}`)).body;
    expect(detail.appointments.length).toBe(1);
    expect((await api(`/directory/${emp.body.profile.id}`)).body.dispatchAssignments.length).toBeGreaterThan(0);
    const suggestions = (await api(`/jobs/${j.body.id}/crew-suggestions?date=2031-03-03`)).body;
    expect(suggestions.items.length).toBe(2);
    expect((await api(`/directory/${emp.body.profile.id}`, { method: "PATCH", json: { active: false } })).body.profile.active).toBe(false);
    expect((await api("/directory")).body.items.length).toBe(1);
  });

  it("runs recurring agreements with separate service and billing schedules, idempotently, as drafts only", async () => {
    const created = await api("/agreements", { method: "POST", json: {
      customerId, name: "Quarterly common-area touch-up", scope: "Touch up hallway paint",
      startsOn: "2026-01-01", endsOn: "2026-12-31",
      serviceSchedule: { frequency: "quarterly", interval: 1, anchor: "2026-01-15" },
      billingSchedule: { frequency: "monthly", interval: 1, anchor: "2026-01-01" },
      billingAmountCents: 12500,
    } });
    expect(created.status).toBe(201);
    const id = created.body.agreement.id;
    expect((await api("/agreements", { method: "POST", json: { customerId, name: "bad", startsOn: "2026-01-01", serviceSchedule: { frequency: "daily", interval: 1, anchor: "2026-01-01" }, billingSchedule: { frequency: "monthly", interval: 1, anchor: "2026-01-01" } } })).status).toBe(400);
    const dry = await api("/agreements/generate", { method: "POST", json: { through: "2026-06-30", agreementId: id, dryRun: true } });
    expect(dry.body.created.filter((c: { kind: string }) => c.kind === "service").map((c: { dueOn: string }) => c.dueOn)).toEqual(["2026-01-15", "2026-04-15"]);
    expect(dry.body.created.filter((c: { kind: string }) => c.kind === "billing").length).toBe(6);
    const run = await api("/agreements/generate", { method: "POST", json: { through: "2026-06-30", agreementId: id } });
    expect(run.body.created.length).toBe(8);
    const again = await api("/agreements/generate", { method: "POST", json: { through: "2026-06-30", agreementId: id } });
    expect(again.body.created.length).toBe(0);
    // Billing produced drafts with no number; service produced unscheduled jobs with a scheduling task.
    const invoiceIds = run.body.created.filter((c: { invoiceId?: string }) => c.invoiceId).map((c: { invoiceId: string }) => c.invoiceId);
    const rows = await db.select({ status: invoices.status, number: invoices.number }).from(invoices).where(eq(invoices.tenantId, tenantId));
    expect(rows.filter((r) => invoiceIds.length && r.status === "draft" && r.number === null).length).toBeGreaterThanOrEqual(6);
    const jobId = run.body.created.find((c: { jobId?: string }) => c.jobId).jobId;
    expect((await api(`/jobs/${jobId}`)).body.status).toBe("unscheduled");
    expect((await api(`/tasks?jobId=${jobId}`)).body.items.length).toBe(1);
    // Pausing stops generation.
    await api(`/agreements/${id}`, { method: "PATCH", json: { version: 1, status: "paused" } });
    expect((await api("/agreements/generate", { method: "POST", json: { through: "2026-12-31", agreementId: id } })).body.created.length).toBe(0);
    expect((await api(`/agreements/${id}`)).body.history.length).toBe(8);
  });

  it("stores editable invoice and proposal templates with one default per kind", async () => {
    const a = await api("/templates", { method: "POST", json: { kind: "invoice", name: "Property managers", content: { title: "Invoice", intro: "Thanks", terms: "Net 15", footer: "Fictional Workforce Test Co" }, isDefault: true } });
    expect(a.status).toBe(201);
    const b = await api("/templates", { method: "POST", json: { kind: "invoice", name: "Homeowners", isDefault: true } });
    const list = (await api("/templates?kind=invoice")).body.items as { id: string; isDefault: boolean }[];
    expect(list.filter((t) => t.isDefault).map((t) => t.id)).toEqual([b.body.template.id]);
    expect((await api(`/templates/${a.body.template.id}`, { method: "PATCH", json: { version: 1, content: { title: "Statement", intro: "", terms: "Net 10", footer: "" }, isDefault: true } })).status).toBe(200);
    expect((await api(`/templates/${a.body.template.id}`, { method: "PATCH", json: { version: 1, name: "stale" } })).status).toBe(409);
    expect((await api("/templates", { method: "POST", json: { kind: "invoice", name: "x", content: { title: "" } } })).status).toBe(400);
    expect((await api("/templates", { method: "POST", as: dispatcher, json: { kind: "invoice", name: "x" } })).status).toBe(403);
    const job = await completedJob(customerId);
    const inv = await draft(job, [5000]);
    const preview = (await api(`/invoices/${inv}/preview`)).body;
    expect(preview.template.content.title).toBe("Statement");
    expect(preview.totalCents).toBe(5000);
  });
});
