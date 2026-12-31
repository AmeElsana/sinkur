"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";

type F<T = unknown> = { value: T | null; source: "manual" | "extracted" | "missing" };
type Fields = Record<string, F>;
type Evidence = { value: unknown; confidence: "high" | "medium" | "low"; evidence: string };
export type RecordDetail = {
  record: { id: string; kind: string; status: string; priority: string; revision: number; version: number; workOrderNumber: string | null; senderEmail: string | null; receivedAt: string | null; jobId: string | null; data: Record<string, Evidence | unknown> & { warnings?: string[]; statusClaim?: Evidence; trades?: string[]; schedulingRequest?: Evidence }; fields: Fields };
  source: { subject: string; body: string; senderName: string | null; senderEmail: string | null; sentAt: string | null; mailboxAddress: string; attachmentNames: string[] } | null;
  related: { id: string; status: string; revision: number; receivedAt: string | null; kind: string }[];
  sameUnit: { id: string; workOrderNumber: string | null; receivedAt: string | null; status: string }[];
  job: { id: string; status: string; legacyWorkOrderRef: string | null } | null;
  conflict: string | null;
  history: { id: string; eventType: string; actorSubject: string; occurredAt: string; payload: Record<string, unknown> }[];
};

const KIND = { work_order: "Work order", service_request: "Service request", estimate: "Estimate", proposal: "Proposal", invoice: "Invoice", receipt: "Receipt", payment: "Payment", scheduling: "Scheduling request", update: "Job update", other: "Email" } as Record<string, string>;
const STATUS = { pending_review: "Needs review", accepted: "Accepted", rejected: "Rejected", ignored: "Filtered", duplicate: "Duplicate", superseded: "Replaced by a revision" } as Record<string, string>;
const EVIDENCE_KEY: Record<string, string> = { workOrderNumber: "workOrderNumber", originalWorkOrderDate: "originalWorkOrderDate", requestedCompletionDate: "requestedCompletionDate", scope: "scope", propertyLine1: "property", unit: "property", invoiceNumber: "invoiceNumber", invoiceTotalCents: "invoiceTotalCents", amountDueCents: "amountDueCents", authorizationLimitCents: "authorizationLimitCents", estimateTotalCents: "estimateTotalCents", customerName: "customer", customerEmail: "customer", tenantName: "tenant" };
const GROUPS: { title: string; fields: [string, string, "text" | "date" | "cents" | "email"][] }[] = [
  { title: "Work", fields: [["workOrderNumber", "Work order number", "text"], ["originalWorkOrderDate", "Original work order date", "date"], ["requestedCompletionDate", "Requested completion (deadline)", "date"], ["scope", "Scope of work", "text"]] },
  { title: "Customer", fields: [["customerName", "Customer or property manager", "text"], ["customerEmail", "Email", "email"], ["customerPhone", "Phone", "text"]] },
  { title: "Property", fields: [["propertyLine1", "Street address", "text"], ["unit", "Unit", "text"], ["city", "City", "text"], ["state", "State", "text"], ["postal", "ZIP", "text"], ["tenantName", "Tenant", "text"], ["tenantPhone", "Tenant phone", "text"]] },
  { title: "Money", fields: [["authorizationLimitCents", "Authorization limit (NTE), not an amount owed", "cents"], ["estimateTotalCents", "Estimate or proposal total", "cents"], ["invoiceNumber", "Invoice number", "text"], ["invoiceTotalCents", "Invoice total", "cents"], ["amountDueCents", "Amount due", "cents"]] },
];
const money = (c: unknown) => typeof c === "number" ? (c / 100).toLocaleString("en-US", { style: "currency", currency: "USD" }) : "";

async function post(path: string, method: string, body: unknown) {
  const res = await fetch("/api/records/" + path, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.message ?? json.error ?? "Request failed");
  return json;
}

export function RecordReview({ detail, customers }: { detail: RecordDetail; customers: { id: string; name: string; email: string | null }[] }) {
  const router = useRouter();
  const r = detail.record;
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [customerId, setCustomerId] = useState("");
  const pending = r.status === "pending_review";
  const changed = Object.keys(draft).length > 0;

  async function run(fn: () => Promise<unknown>, done?: string) {
    setBusy(true); setError(""); setNotice("");
    try { await fn(); if (done) setNotice(done); setDraft({}); router.refresh(); } catch (e) { setError(e instanceof Error ? e.message : "Something went wrong."); } finally { setBusy(false); }
  }
  const display = (key: string, type: string) => {
    const f = r.fields[key];
    if (key in draft) return draft[key]!;
    if (!f || f.value === null) return "";
    return type === "cents" ? ((f.value as number) / 100).toFixed(2) : String(f.value);
  };
  const saveCorrections = () => run(async () => {
    const corrections: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(draft)) {
      const type = GROUPS.flatMap((g) => g.fields).find((f) => f[0] === k)?.[2];
      corrections[k] = v.trim() === "" ? null : type === "cents" ? Math.round(Number(v.replace(/[$,]/g, "")) * 100) : v;
    }
    await post(r.id, "PATCH", { version: r.version, corrections });
  }, "Corrections saved. They will not be overwritten by future syncs.");

  return (
    <div className="record-review">
      <p className="page-eyebrow"><Link href="/review">Needs review</Link> / {KIND[r.kind] ?? "Record"}</p>
      <header className="record-head">
        <div>
          <h1 className="page-title">{KIND[r.kind] ?? "Record"}{r.workOrderNumber ? ` ${r.workOrderNumber}` : ""}{r.revision > 1 ? ` · revision ${r.revision}` : ""}</h1>
          <p className="page-lead">{STATUS[r.status] ?? r.status}{r.priority === "emergency" ? " · Emergency" : r.priority === "high" ? " · High priority" : ""}{r.receivedAt ? ` · received ${new Date(r.receivedAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}` : ""}</p>
        </div>
        {r.priority === "emergency" && <span className="badge badge--danger">Emergency</span>}
      </header>
      {detail.conflict && <p className="alert alert--error" role="alert">{detail.conflict}</p>}
      {(r.data.warnings ?? []).length > 0 && <ul className="alert alert--muted record-warnings">{(r.data.warnings ?? []).map((w) => <li key={w}>{w}</li>)}</ul>}
      <div className="record-grid">
        <section className="panel">
          <h2 className="panel-title">What Sinkur found</h2>
          <p className="panel-desc">Edit anything that is wrong. Your corrections always win and are kept through future syncs. Clear a field to go back to the extracted value.</p>
          {GROUPS.map((g) => (
            <fieldset key={g.title} className="record-fields">
              <legend>{g.title}</legend>
              {g.fields.map(([key, label, type]) => {
                const f = r.fields[key];
                const ev = (r.data[EVIDENCE_KEY[key] ?? key] as Evidence | undefined);
                return (
                  <label key={key} className="record-field">
                    <span>{label} {f?.source === "manual" ? <em className="badge">Edited</em> : ev ? <em className={`confidence confidence--${ev.confidence}`}>{ev.confidence}</em> : null}</span>
                    {key === "scope" ? <textarea className="input" rows={3} value={display(key, type)} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} disabled={busy} />
                      : <input className="input" type={type === "date" ? "date" : "text"} inputMode={type === "cents" ? "decimal" : undefined} value={display(key, type)} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} disabled={busy} placeholder={f?.value === null ? "Not found" : undefined} />}
                    {ev?.evidence && f?.source !== "manual" && <small className="record-evidence">“{ev.evidence}”</small>}
                    {type === "cents" && f?.value !== null && f?.value !== undefined && !(key in draft) && <small>{money(f.value)}</small>}
                  </label>
                );
              })}
            </fieldset>
          ))}
          <div className="btn-group"><button className="btn btn-primary" disabled={!changed || busy} onClick={() => void saveCorrections()}>Save corrections</button>{changed && <button className="btn btn-secondary" disabled={busy} onClick={() => setDraft({})}>Discard</button>}</div>
        </section>
        <aside className="stack">
          <section className="panel">
            <h2 className="panel-title">Decision</h2>
            {pending ? (
              <>
                <p className="panel-desc">Accepting creates or links the customer, the property (by exact unit) and the job. It never changes a job's status, sends anything, or treats an authorization limit as money owed.</p>
                <label className="record-field"><span>Customer</span>
                  <select className="input" value={customerId} onChange={(e) => setCustomerId(e.target.value)} disabled={busy}>
                    <option value="">Match by email or create from the fields</option>
                    {customers.map((c) => <option key={c.id} value={c.id}>{c.name}{c.email ? ` (${c.email})` : ""}</option>)}
                  </select>
                </label>
                <div className="btn-group">
                  <button className="btn btn-primary" disabled={busy || changed} onClick={() => void run(async () => { const res = await post(`${r.id}/accept`, "POST", customerId ? { customerId } : {}); if (res.jobId) router.push(`/jobs/${res.jobId}`); }, "Accepted.")}>Accept</button>
                  <button className="btn btn-secondary" disabled={busy} onClick={() => void run(() => post(`${r.id}/reject`, "POST", {}), "Rejected. You can restore it later.")}>Not a job</button>
                </div>
                {changed && <p className="panel-desc">Save or discard your corrections first.</p>}
              </>
            ) : (
              <>
                <p className="panel-desc">{STATUS[r.status]}.{detail.job ? <> Linked to <Link href={`/jobs/${detail.job.id}`}>job {detail.job.legacyWorkOrderRef ?? detail.job.id.slice(0, 8)}</Link> ({detail.job.status.replace("_", " ")}).</> : null}</p>
                <div className="btn-group">
                  {["rejected", "ignored", "duplicate", "superseded"].includes(r.status) && <button className="btn btn-secondary" disabled={busy} onClick={() => void run(() => post(`${r.id}/restore`, "POST", {}), "Restored to Needs review.")}>Restore</button>}
                  {r.status === "accepted" && <button className="btn btn-secondary" disabled={busy} onClick={() => void run(() => post(`${r.id}/reopen`, "POST", {}), "Reopened for review. The job and customer were kept.")}>Undo accept</button>}
                </div>
              </>
            )}
          </section>
          {pending && detail.sameUnit.length > 0 && (
            <section className="panel">
              <h2 className="panel-title">Same unit</h2>
              <p className="panel-desc">Other open records for this exact unit. Merge if this email is about the same work.</p>
              <ul className="record-links">{detail.sameUnit.map((s) => <li key={s.id}><Link href={`/review/${s.id}`}>{s.workOrderNumber ?? "Record"} · {STATUS[s.status]}</Link> <button className="text-action" disabled={busy} onClick={() => void run(() => post(`${r.id}/merge`, "POST", { intoId: s.id }), "Merged as a duplicate.")}>Merge into</button></li>)}</ul>
            </section>
          )}
          {pending && (
            <section className="panel">
              <h2 className="panel-title">More actions</h2>
              <form className="btn-group" onSubmit={(e) => { e.preventDefault(); const unit = String(new FormData(e.currentTarget).get("unit") ?? ""); void run(() => post(`${r.id}/split`, "POST", { unit }), `Split: a second record was created for unit ${unit}.`); }}>
                <input className="input" name="unit" placeholder="Other unit, e.g. 3C" aria-label="Unit for split record" required style={{ maxWidth: 160 }} />
                <button className="btn btn-secondary" disabled={busy}>Split for another unit</button>
              </form>
              {r.senderEmail && <div className="btn-group" style={{ marginTop: "var(--space-3)" }}>
                <button className="btn btn-secondary" disabled={busy} onClick={() => void run(() => post(`${r.id}/remember`, "POST", { scope: "sender_email", classification: "personal" }), `Mail from ${r.senderEmail} will be treated as personal.`)}>Always personal from this sender</button>
                <button className="btn btn-secondary" disabled={busy} onClick={() => void run(() => post(`${r.id}/remember`, "POST", { scope: "sender_domain", ignore: true }), `Mail from @${r.senderEmail?.split("@")[1]} will be filtered.`)}>Ignore this sender's domain</button>
                {customerId && <button className="btn btn-secondary" disabled={busy} onClick={() => void run(() => post(`${r.id}/remember`, "POST", { scope: "sender_email", customerId }), "This sender will be matched to the chosen customer.")}>Always this customer for this sender</button>}
              </div>}
            </section>
          )}
          {detail.related.length > 0 && <section className="panel"><h2 className="panel-title">Revisions and copies</h2><ul className="record-links">{detail.related.map((x) => <li key={x.id}><Link href={`/review/${x.id}`}>{KIND[x.kind]} · revision {x.revision}</Link> · {STATUS[x.status]}{x.receivedAt ? ` · ${x.receivedAt.slice(0, 10)}` : ""}</li>)}</ul></section>}
          <section className="panel"><h2 className="panel-title">History</h2>{detail.history.length ? <ul className="record-links">{detail.history.map((h) => <li key={h.id}>{h.eventType.replace("record_", "").replace(/_/g, " ")} · {new Date(h.occurredAt).toLocaleString("en-US", { dateStyle: "short", timeStyle: "short" })}</li>)}</ul> : <p className="panel-desc">No changes yet.</p>}</section>
        </aside>
      </div>
      {detail.source && (
        <section className="panel record-source">
          <h2 className="panel-title">Source email</h2>
          <p className="panel-desc">{detail.source.subject} · from {detail.source.senderName ? `${detail.source.senderName} ` : ""}&lt;{detail.source.senderEmail}&gt; · in {detail.source.mailboxAddress}{detail.source.attachmentNames.length ? ` · attachments: ${detail.source.attachmentNames.join(", ")}` : ""}</p>
          <pre>{detail.source.body.slice(0, 6000)}</pre>
        </section>
      )}
      {notice && <p role="status" className="alert alert--muted">{notice}</p>}
      {error && <p role="alert" className="alert alert--error">{error}</p>}
    </div>
  );
}
