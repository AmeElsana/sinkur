"use client";
import { useState } from "react";

export type Customer = { id: string; name: string; email: string | null };
export type JobSource = { id: string; subject: string; orderRef: string | null; progress: string | null; excerpt: string; customerId: string | null; clientName: string | null; clientEmail: string | null; clientPhone: string | null; documentDescription: string | null };

async function send(path: string, body: unknown) {
  const res = await fetch("/api/email-workspace/" + path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message ?? data.error ?? "Request failed");
  return data;
}

/**
 * Turns a confirmed work order into a job. Nothing is assumed: the customer, description and status are shown
 * for the office to confirm, the job stays open unless the source says the work is completed or canceled, and
 * the service date is left empty unless someone enters one (an email date is not a work date).
 */
export function CreateJob({ doc, customers, close, onDone }: { doc: JobSource; customers: Customer[]; close: () => void; onDone: (jobId: string) => void }) {
  const suggested = doc.customerId ?? customers.find((c) => doc.clientEmail && c.email?.toLowerCase() === doc.clientEmail.toLowerCase())?.id ?? "";
  const [customerId, setCustomerId] = useState(suggested || (doc.clientName ? "new" : ""));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const status = doc.progress === "completed" ? "completed" : doc.progress === "canceled" ? "canceled" : "unscheduled";
  // Prefer the reviewed description; otherwise the email text without its "Field: value" lines (work order, customer, status…).
  const scope = (doc.excerpt ?? "").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/^[A-Za-z][A-Za-z /#-]{1,30}:\s/.test(l)).join(" ");
  const description = (doc.documentDescription ?? (scope || doc.excerpt) ?? "").trim().slice(0, 500);
  return (
    <form
      className="digest-review"
      aria-label="Create job"
      onSubmit={async (event) => {
        event.preventDefault();
        setPending(true);
        setError("");
        const f = new FormData(event.currentTarget);
        try {
          let id = customerId;
          if (id === "new") {
            const r = await send("clients", { clients: [{ documentId: doc.id, name: String(f.get("name") ?? ""), email: String(f.get("email") ?? ""), phone: String(f.get("phone") ?? "") }] });
            if (r.errors?.length) throw new Error(r.errors[0].message);
            id = r.customers?.[0]?.customerId;
            if (!id) throw new Error("The customer could not be created.");
          }
          if (!id) throw new Error("Choose a customer.");
          const job = await send("history/publish", { documentId: doc.id, customerId: id, kind: "job", reference: String(f.get("reference") ?? ""), eventDate: String(f.get("date") ?? "") || null, status: String(f.get("status") ?? "unscheduled"), description: String(f.get("description") ?? "") });
          onDone(job.id);
        } catch (e) {
          setError(e instanceof Error ? e.message : "Could not create the job.");
        } finally {
          setPending(false);
        }
      }}
    >
      <h3>Create job from {doc.orderRef}</h3>
      <p className="digest-muted">{doc.subject}. Check each field; nothing is saved until you create the job.</p>
      <div className="digest-fields">
        <label>
          Customer
          <select className="input" value={customerId} onChange={(e) => setCustomerId(e.target.value)} required disabled={Boolean(doc.customerId)}>
            <option value="">Choose…</option>
            <option value="new">New customer{doc.clientName ? `: ${doc.clientName}` : ""}</option>
            {customers.map((c) => <option key={c.id} value={c.id}>{c.name}{c.email ? ` (${c.email})` : ""}</option>)}
          </select>
        </label>
        <label>Work order reference<input className="input" name="reference" defaultValue={doc.orderRef ?? ""} required maxLength={80} /></label>
        <label>
          Status
          <select className="input" name="status" defaultValue={status}>
            <option value="unscheduled">Open (to schedule)</option>
            <option value="completed">Completed</option>
            <option value="canceled">Canceled</option>
          </select>
        </label>
        <label>Service date (optional)<input className="input" type="date" name="date" max={new Date().toISOString().slice(0, 10)} /></label>
      </div>
      {customerId === "new" && (
        <div className="digest-fields">
          <label>Customer name<input className="input" name="name" defaultValue={doc.clientName ?? ""} required maxLength={180} /></label>
          <label>Email<input className="input" name="email" type="email" defaultValue={doc.clientEmail ?? ""} maxLength={320} /></label>
          <label>Phone<input className="input" name="phone" defaultValue={doc.clientPhone ?? ""} maxLength={40} /></label>
        </div>
      )}
      <label className="digest-paste">Description<textarea className="input" name="description" rows={3} defaultValue={description} required maxLength={500} /></label>
      {error && <p role="alert">{error}</p>}
      <div className="digest-actions">
        <button className="btn btn-primary" disabled={pending}>{pending ? "Creating…" : "Create job"}</button>
        <button className="btn" type="button" onClick={close}>Cancel</button>
      </div>
    </form>
  );
}
