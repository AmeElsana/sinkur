import { describe, it, expect } from "vitest";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createDb, jobs } from "@sinkur/db";
import { eq } from "drizzle-orm";

const base = process.env.API_URL ?? "http://127.0.0.1:3001";
const tenant = process.env.DEV_TENANT_ID;
const fixtures = process.env.SINKUR_MAIL_FIXTURE_DIR;
const T = `${base}/v1/tenants/${tenant}`;
const admin = { "content-type": "application/json", "x-clerk-user-id": process.env.DEV_CLERK_USER_ID ?? "user_bootstrap_admin" };
const tech = { ...admin, "x-clerk-user-id": process.env.DEV_TECHNICIAN_CLERK_USER_ID ?? "tech_pilot_1" };
const tag = String(Date.now()).slice(-7);
const api = async (path: string, init: RequestInit & { json?: unknown } = {}) => {
  const res = await fetch(T + path, { ...init, headers: { ...admin, ...(init.headers as object) }, body: init.json !== undefined ? JSON.stringify(init.json) : init.method && init.method !== "GET" && init.method !== "DELETE" ? "{}" : init.body });
  return { status: res.status, body: (await res.json().catch(() => ({}))) as any };
};

/** Minimal single-page PDF with one text line per row (fictional content only). */
function pdf(lines: string[]) {
  const esc = (s: string) => s.replace(/[\\()]/g, (c) => "\\" + c);
  const stream = "BT /F1 10 Tf 14 TL 40 800 Td " + lines.map((l) => `(${esc(l)}) '`).join(" ") + " ET";
  const objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>", "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>", `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("") + `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "binary");
}
function eml(o: { id: string; from: string; to: string; subject: string; body: string; hoursAgo?: number; pdf?: { name: string; bytes: Buffer } }) {
  const date = new Date(Date.now() - (o.hoursAgo ?? 1) * 3600_000).toUTCString();
  const head = `Message-ID: <${o.id}@fixture.test>\r\nDate: ${date}\r\nFrom: ${o.from}\r\nTo: ${o.to}\r\nSubject: ${o.subject}\r\nMIME-Version: 1.0\r\n`;
  if (!o.pdf) return `${head}Content-Type: text/plain; charset=utf-8\r\n\r\n${o.body}\r\n`;
  const b = "b" + o.id.replace(/\W/g, "");
  return `${head}Content-Type: multipart/mixed; boundary="${b}"\r\n\r\n--${b}\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${o.body}\r\n--${b}\r\nContent-Type: application/pdf; name="${o.pdf.name}"\r\nContent-Disposition: attachment; filename="${o.pdf.name}"\r\nContent-Transfer-Encoding: base64\r\n\r\n${o.pdf.bytes.toString("base64").replace(/.{76}/g, "$&\r\n")}\r\n--${b}--\r\n`;
}
const WO = `7${tag}`;
const woPdf = (unit: string, scope: string, wo = WO) => pdf(["MAPLEWOOD PROPERTY MANAGEMENT", "WORK ORDER", `Work Order #: ${wo}`, "Work Order Date: 03/14/2026", "Requested Completion: 03/21/2026", `Address: 4521 Elmwood Drive, Apt ${unit}, Annandale, VA 22003`, "Tenant: Jordan Rivera", "Property Manager: Casey Morgan", `Email: cmorgan${tag}@maplewood-pm.example`, "NTE: $350.00", `Description: ${scope}`]);

async function mailbox(address: string, files: Record<string, string>) {
  const dir = join(fixtures!, address);
  await mkdir(dir, { recursive: true });
  for (const [name, content] of Object.entries(files)) await writeFile(join(dir, name), content);
  const existing = (await api("/mail-accounts")).body.accounts.find((a: { address: string; provider: string }) => a.address === address && a.provider === "fixture");
  const id = existing?.id ?? (await api("/mail-accounts/fixture", { method: "POST", json: { address } })).body.account.id;
  if (existing?.status === "disconnected") await api("/mail-accounts/fixture", { method: "POST", json: { address } });
  const r = await api(`/mail-accounts/${id}/sync?wait=1`, { method: "POST" });
  expect(r.body, JSON.stringify(r.body)).toMatchObject({ status: "succeeded" });
  return id as string;
}
const records = async () => (await api("/records?status=all&limit=500")).body.records as any[];

describe.runIf(Boolean(tenant && process.env.RUN_INTEGRATION_TESTS && fixtures))("email to reviewed records (synthetic mail)", () => {
  const office = `office${tag}@fictional-decorating.example`;
  const owner = `owner${tag}@fictional-decorating.example`;
  const pm = `Casey Morgan <cmorgan${tag}@maplewood-pm.example>`;

  it("extracts a PDF work order, collapses forwarded and cross-inbox duplicates, links a revision and keeps units apart", async () => {
    await mailbox(office, {
      "1.eml": eml({ id: `wo1-${tag}`, from: pm, to: office, subject: `Work Order ${WO} - Maplewood Commons`, body: "Please see the attached work order.", hoursAgo: 30, pdf: { name: `WO-${WO}.pdf`, bytes: woPdf("3B", "Kitchen faucet leaking under sink.") } }),
      "2.eml": eml({ id: `personal-${tag}`, from: "Aunt May <may@family.example>", to: office, subject: "Dinner Sunday?", body: "Family dinner at mom's on Sunday. Love you!", hoursAgo: 20 }),
      "3.eml": eml({ id: `wo1rev-${tag}`, from: pm, to: office, subject: `Revised Work Order ${WO}`, body: "Updated scope attached.", hoursAgo: 10, pdf: { name: `WO-${WO}-rev.pdf`, bytes: woPdf("3B", "Kitchen faucet leaking under sink. Also replace shutoff valve.") } }),
      "4.eml": eml({ id: `wo2-${tag}`, from: pm, to: office, subject: `Work Order 8${tag} - Maplewood Commons`, body: "Another unit.", hoursAgo: 9, pdf: { name: `WO-8${tag}.pdf`, bytes: woPdf("3C", "Bedroom door sticks.", `8${tag}`) } }),
    });
    // The owner received the original work order too (same Message-ID) plus a forward of it.
    await mailbox(owner, {
      "1.eml": eml({ id: `wo1-${tag}`, from: pm, to: owner, subject: `Work Order ${WO} - Maplewood Commons`, body: "Please see the attached work order.", hoursAgo: 30, pdf: { name: `WO-${WO}.pdf`, bytes: woPdf("3B", "Kitchen faucet leaking under sink.") } }),
      "2.eml": eml({ id: `fwd-${tag}`, from: `Office <${office}>`, to: owner, subject: `Fwd: Work Order ${WO} - Maplewood Commons`, body: "FYI", hoursAgo: 29, pdf: { name: `WO-${WO}.pdf`, bytes: woPdf("3B", "Kitchen faucet leaking under sink.") } }),
    });
    const all = (await records()).filter((r) => r.workOrderNumber === WO || r.workOrderNumber === `8${tag}` || r.senderEmail === "may@family.example");
    const original = all.find((r) => r.workOrderNumber === WO && r.revision === 1 && r.status !== "duplicate");
    expect(original).toBeTruthy();
    expect(original.kind).toBe("work_order");
    expect(original.fields.originalWorkOrderDate.value).toBe("2026-03-14");
    expect(original.fields.requestedCompletionDate.value).toBe("2026-03-21");
    expect(original.fields.authorizationLimitCents.value).toBe(35000);
    expect(original.fields.invoiceTotalCents.value).toBeNull();
    expect(original.fields.unit.value).toBe("3B");
    expect(original.status).toBe("superseded");
    // Same Message-ID in the second inbox is not extracted again; the forward is a duplicate of the original content.
    expect(all.filter((r) => r.workOrderNumber === WO && r.revision === 1).length).toBe(2);
    expect(all.find((r) => r.workOrderNumber === WO && r.status === "duplicate")).toBeTruthy();
    const revised = all.find((r) => r.workOrderNumber === WO && r.revision === 2);
    expect(revised.status).toBe("pending_review");
    expect(revised.warnings[0]).toMatch(/Revised work order/);
    expect(all.find((r) => r.senderEmail === "may@family.example").status).toBe("ignored");
    const other = all.find((r) => r.workOrderNumber === `8${tag}`);
    expect(other.fields.unit.value).toBe("3C");

    // Different units cannot be merged.
    expect((await api(`/records/${other.id}/merge`, { method: "POST", json: { intoId: revised.id } })).status).toBe(409);

    // Accept the revision: customer, unit-level property and job are created; NTE is not billed.
    const accepted = await api(`/records/${revised.id}/accept`, { method: "POST", json: {} });
    expect(accepted.status).toBe(200);
    expect(accepted.body.jobId).toBeTruthy();
    const job = (await api(`/jobs/${accepted.body.jobId}`)).body;
    expect(job.status).toBe("unscheduled");
    // The other unit becomes a separate property for the same customer.
    const acceptedOther = await api(`/records/${other.id}/accept`, { method: "POST", json: { customerId: accepted.body.customerId } });
    expect(acceptedOther.status).toBe(200);
    expect(acceptedOther.body.propertyId).not.toBe(accepted.body.propertyId);
    expect(acceptedOther.body.jobId).not.toBe(accepted.body.jobId);
    // Accepting twice is refused.
    expect((await api(`/records/${revised.id}/accept`, { method: "POST", json: {} })).status).toBe(409);
  });

  it("never reopens a completed job, keeps manual corrections through re-sync, and remembers sender decisions", async () => {
    const all = await records();
    const accepted = all.find((r) => r.workOrderNumber === WO && r.status === "accepted");
    const db = createDb(process.env.DATABASE_URL!);
    await db.update(jobs).set({ status: "completed" }).where(eq(jobs.id, accepted.jobId));
    // A late follow-up request about the same work order arrives.
    await mailbox(office, { "5.eml": eml({ id: `follow-${tag}`, from: pm, to: office, subject: `RE: Work Order ${WO}`, body: `Work Order #: ${WO}\nAddress: 4521 Elmwood Drive, Apt 3B, Annandale, VA 22003\nDescription: Tenant says faucet drips again. Please send someone.`, hoursAgo: 2 }) });
    const follow = (await records()).find((r) => r.workOrderNumber === WO && r.status === "pending_review");
    expect(follow).toBeTruthy();
    // Manual correction with optimistic locking.
    const detail = (await api(`/records/${follow.id}`)).body;
    expect((await api(`/records/${follow.id}`, { method: "PATCH", json: { version: detail.record.version + 5, corrections: { scope: "x" } } })).status).toBe(409);
    const corrected = await api(`/records/${follow.id}`, { method: "PATCH", json: { version: detail.record.version, corrections: { scope: "Faucet drip recheck (warranty)", priority: "high" } } });
    expect(corrected.status).toBe(200);
    expect(corrected.body.record.fields.scope).toEqual({ value: "Faucet drip recheck (warranty)", source: "manual" });
    // Historical re-sync of the same mailbox (full history) does not overwrite the correction or duplicate the record.
    const acct = (await api("/mail-accounts")).body.accounts.find((a: { address: string }) => a.address === office);
    await api(`/mail-accounts/${acct.id}`, { method: "PATCH", json: { historyTargetDays: 0 } });
    await api(`/mail-accounts/${acct.id}/sync?wait=1`, { method: "POST" });
    const after = (await api(`/records/${follow.id}`)).body;
    expect(after.record.fields.scope.value).toBe("Faucet drip recheck (warranty)");
    expect((await records()).filter((r) => r.workOrderNumber === WO && r.status === "pending_review").length).toBe(1);
    // Accepting links to the completed job without reopening it, and reports the conflict.
    const linked = await api(`/records/${follow.id}/accept`, { method: "POST", json: {} });
    expect(linked.status).toBe(200);
    expect(linked.body.jobId).toBe(accepted.jobId);
    expect(linked.body.linkedExisting).toBe(true);
    const [jobRow] = await db.select({ status: jobs.status }).from(jobs).where(eq(jobs.id, accepted.jobId));
    expect(jobRow!.status).toBe("completed");
    expect((await api(`/records/${follow.id}`)).body.conflict).toMatch(/completed job was not reopened/);
    // History of the correction is kept, and the decision is reversible.
    expect((await api(`/records/${follow.id}`)).body.history.map((h: { eventType: string }) => h.eventType)).toEqual(expect.arrayContaining(["record_corrected", "record_accepted"]));
    expect((await api(`/records/${follow.id}/reopen`, { method: "POST", json: {} })).status).toBe(200);
    expect((await api(`/records/${follow.id}/reject`, { method: "POST", json: { reason: "test" } })).status).toBe(200);
    expect((await api(`/records/${follow.id}/restore`, { method: "POST", json: {} })).status).toBe(200);
    await (db as unknown as { $client: { end: () => Promise<void> } }).$client.end();
  });

  it("keeps one shared work order independently reviewable and schedulable per unit", async () => {
    const ref = `91${tag}`;
    const inbox = `units${tag}@fictional-decorating.example`;
    const request = (unit: string, scope: string) => eml({
      id: `units-${tag}-${unit}-${scope}`, from: pm, to: inbox, subject: `Work Order ${ref}`,
      body: `Work Order #: ${ref}\nAddress: 4200 Maple Street, Apt ${unit}, Annandale, VA 22003\nDescription: Repair ${scope}.`,
    });
    await mailbox(inbox, { "1.eml": request("101", "faucet"), "2.eml": request("102", "door") });
    const pending = async () => (await records()).filter((r) => r.workOrderNumber === ref && r.status === "pending_review");
    const initial = await pending();
    expect(initial.map((r) => r.fields.unit.value).sort()).toEqual(["101", "102"]);
    const first = initial.find((r) => r.fields.unit.value === "101");
    const second = initial.find((r) => r.fields.unit.value === "102");
    const split = await api(`/records/${first.id}/split`, { method: "POST", json: { unit: "Apt 103" } });
    expect(split.status).toBe(200);
    const accept = async (id: string) => {
      const result = await api(`/records/${id}/accept`, { method: "POST" });
      expect(result.status).toBe(200);
      return result.body;
    };
    const a = await accept(first.id);
    // Project inbox has no confirmed unit. Even a single matching job must
    // not absorb a new document on the strength of a shared reference.
    const inboxText = `Work order: ${ref}\nDescription: ${a.record.data.scope.value}`;
    const upload = await api("/email-workspace/import", { method: "POST", json: {
      files: [{ name: "order-" + ref + ".txt", data: Buffer.from(inboxText).toString("base64") }],
    } });
    expect(upload.status).toBe(200);
    const source = (await api("/email-workspace")).body.documents.find((d: { orderRef: string }) => d.orderRef === ref);
    const publishOrder = () => api("/email-workspace/history/publish", { method: "POST", json: {
      kind: "job", documentId: source.id, customerId: a.customerId, reference: ref,
      status: "unscheduled", eventDate: null, description: a.record.data.scope.value,
    } });
    expect(await publishOrder()).toMatchObject({ status: 409, body: { error: "property_review_required" } });
    const b = await accept(second.id);
    expect(await publishOrder()).toMatchObject({ status: 409, body: { error: "reference_conflict" } });
    const c = await accept(split.body.record.id);
    expect(new Set([a.customerId, b.customerId, c.customerId]).size).toBe(1);
    expect(new Set([a.propertyId, b.propertyId, c.propertyId]).size).toBe(3);
    expect(new Set([a.jobId, b.jobId, c.jobId]).size).toBe(3);
    expect((await api(`/records/${second.id}/move`, { method: "POST", json: { jobId: a.jobId } })).status).toBe(409);

    // A revision of 101 corrected to 102 must follow the corrected property,
    // even though it still points to 101's earlier record.
    await mailbox(inbox, { "3.eml": request("101", "hinges") });
    const [revision] = await pending();
    expect(revision.revision).toBe(2);
    const detail = (await api(`/records/${revision.id}`)).body.record;
    expect(detail.revisionOfId).toBe(first.id);
    const correction = await api(`/records/${revision.id}`, {
      method: "PATCH", json: { version: detail.version, corrections: { propertyLine1: "4200 Maple Street", unit: "Unit 102" } },
    });
    expect(correction.body.record.unitKey).toBe(b.record.unitKey);
    expect((await api(`/records/${revision.id}/merge`, { method: "POST", json: { intoId: first.id } })).status).toBe(409);
    expect((await api(`/records/${revision.id}/accept`, { method: "POST", json: { jobId: a.jobId } })).status).toBe(409);
    expect(await accept(revision.id)).toMatchObject({ jobId: b.jobId, propertyId: b.propertyId, linkedExisting: true });
    for (const { jobId, propertyId } of [a, b, c]) {
      const { items } = (await api(`/tasks?jobId=${jobId}`)).body;
      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({ source: "record", jobId, propertyId });
    }

    // Dispatch and bill 101 while the other two units are still waiting.
    const post = (path: string, json: object) => api(path, {
      method: "POST", headers: { "idempotency-key": crypto.randomUUID() }, json,
    });
    const scheduled = await post(`/jobs/${a.jobId}/schedule`, {
      technicianClerkUserId: process.env.DEV_TECHNICIAN_CLERK_USER_ID ?? "tech_pilot_1",
    });
    expect(scheduled.status).toBe(200);
    for (const transition of ["en_route", "on_site", "complete"]) {
      expect((await post(`/jobs/${a.jobId}/transitions`, { transition })).status).toBe(200);
    }
    const draft = await post("/invoices/draft", { jobId: a.jobId });
    expect(draft.status).toBe(201);
    expect((await post(`/invoices/${draft.body.id}/issue`, {})).body.status).toBe("issued");
    expect((await api(`/invoices/${draft.body.id}`)).body.jobId).toBe(a.jobId);
    for (const job of [b, c]) expect((await api(`/jobs/${job.jobId}`)).body.status).toBe("unscheduled");

    // A historical invoice with only this shared number needs an explicit job.
    const invoiceRef = "INV-" + tag;
    const text = `Invoice: ${invoiceRef}\nWork order: ${ref}\nInvoice date: 2025-01-01\nInvoice total: USD 90.00\nBalance due: USD 90.00`;
    const imported = await post("/email-workspace/import", { files: [{ name: "opening.txt", data: Buffer.from(text).toString("base64") }] });
    expect(imported.status).toBe(200);
    const doc = (await api("/email-workspace")).body.documents.find((d: { invoiceRef: string }) => d.invoiceRef === invoiceRef);
    const opening = { documentId: doc.id, customerId: a.customerId, kind: "invoice", reference: invoiceRef,
      eventDate: "2025-01-01", status: "opening", totalCents: 9000, balanceDueCents: 9000, currency: "USD", orderRef: ref };
    const publish = "/email-workspace/history/publish";
    expect((await post(publish, opening)).body.error).toBe("job_conflict");
    const linked = await post(publish, { ...opening, jobId: b.jobId });
    expect(linked.status).toBe(201);
    expect((await api(`/invoices/${linked.body.id}`)).body.jobId).toBe(b.jobId);
  });

  it("applies a remembered sender rule, keeps bulk accept safe, and blocks unauthorized staff", async () => {
    await mailbox(office, {
      "6.eml": eml({ id: `vendor1-${tag}`, from: `Supply Desk <desk@supplier${tag}.example>`, to: office, subject: "Order shipped", body: "Your order of 12 gallons of primer for 900 Oak Street, Arlington, VA 22201 has shipped.", hoursAgo: 1 }),
      "7.eml": eml({ id: `vendor2-${tag}`, from: `Supply Desk <desk@supplier${tag}.example>`, to: office, subject: "Order delivered", body: "Delivered to 900 Oak Street, Arlington, VA 22201. Repair kit included.", hoursAgo: 1 }),
      "8.eml": eml({ id: `inv-${tag}`, from: pm, to: office, subject: `Invoice INV-${tag}`, body: `Invoice #: INV-${tag}\nInvoice Total: $275.50\nAmount Due: $275.50`, hoursAgo: 1 }),
    });
    const all = await records();
    const vendor = all.filter((r) => r.senderEmail === `desk@supplier${tag}.example`);
    expect(vendor.length).toBe(2);
    const remembered = await api(`/records/${vendor[0].id}/remember`, { method: "POST", json: { scope: "sender_domain", ignore: true } });
    expect(remembered.status).toBe(200);
    expect(remembered.body.appliedTo).toBe(2);
    expect((await records()).filter((r) => r.senderEmail === `desk@supplier${tag}.example` && r.status === "pending_review").length).toBe(0);
    const invoice = all.find((r) => r.fields.invoiceNumber.value === `INV-${tag}`);
    expect(invoice.kind).toBe("invoice");
    const bulk = await api("/records/bulk", { method: "POST", json: { ids: [invoice.id], action: "accept" } });
    expect(bulk.body.results[0]).toMatchObject({ ok: false, reason: "needs individual review" });
    expect((await fetch(`${T}/records`, { headers: tech })).status).toBe(403);
    expect((await fetch(`${T}/records/${invoice.id}/accept`, { method: "POST", headers: tech, body: "{}" })).status).toBe(403);
    const summary = (await api("/records/summary")).body;
    expect(summary.filteredPersonalOrMarketing).toBeGreaterThanOrEqual(1);
    expect(summary.awaitingReview).toBeGreaterThanOrEqual(1);
    await api(`/extraction-rules/${remembered.body.rule.id}`, { method: "DELETE" });
  });
});
