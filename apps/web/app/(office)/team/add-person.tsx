"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { sendOps } from "@/lib/display";

const DAYS = [["mon", "Mon"], ["tue", "Tue"], ["wed", "Wed"], ["thu", "Thu"], ["fri", "Fri"], ["sat", "Sat"], ["sun", "Sun"]] as const;
export type PersonInput = { id?: string; kind?: string; name?: string; company?: string | null; email?: string | null; phone?: string | null; clerkUserId?: string | null; trades?: string[]; specialties?: string[]; serviceAreas?: string[]; availability?: Record<string, { start: string; end: string } | null>; notes?: string | null; active?: boolean };
const csv = (v: FormDataEntryValue | null) => String(v ?? "").split(",").map((s) => s.trim()).filter(Boolean);

export function PersonForm({ trades, initial, onSaved, submitLabel }: { trades: { id: string; label: string }[]; initial?: PersonInput; onSaved: () => void; submitLabel: string }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form className="person-form" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setError("");
      const f = new FormData(e.currentTarget);
      const availability: Record<string, { start: string; end: string } | null> = {};
      for (const [d] of DAYS) availability[d] = f.get(`${d}-on`) === "on" ? { start: String(f.get(`${d}-start`)), end: String(f.get(`${d}-end`)) } : null;
      const body = { kind: f.get("kind"), name: f.get("name"), company: f.get("company") || null, email: f.get("email") || null, phone: f.get("phone") || null, clerkUserId: f.get("login") || null, trades: f.getAll("trades").map(String), specialties: csv(f.get("specialties")), serviceAreas: csv(f.get("areas")), availability, notes: f.get("notes") || null };
      try { await (initial?.id ? sendOps(`directory/${initial.id}`, "PATCH", body) : sendOps("directory", "POST", body)); onSaved(); if (!initial?.id) e.currentTarget?.reset(); }
      catch (err) { setError(err instanceof Error ? err.message : "Could not save."); } finally { setBusy(false); }
    }}>
      <label className="record-field"><span>Type</span><select className="input" name="kind" defaultValue={initial?.kind ?? "employee"}><option value="employee">Employee</option><option value="subcontractor">Subcontractor</option></select></label>
      <label className="record-field"><span>Name</span><input className="input" name="name" required maxLength={120} defaultValue={initial?.name} /></label>
      <label className="record-field"><span>Company (subcontractors)</span><input className="input" name="company" defaultValue={initial?.company ?? ""} /></label>
      <label className="record-field"><span>Email</span><input className="input" name="email" type="email" defaultValue={initial?.email ?? ""} /></label>
      <label className="record-field"><span>Phone</span><input className="input" name="phone" defaultValue={initial?.phone ?? ""} /></label>
      <label className="record-field"><span>Sinkur login (optional)</span><input className="input" name="login" defaultValue={initial?.clerkUserId ?? ""} placeholder="Links their account" /></label>
      <fieldset className="record-field person-trades"><span>Trades</span><div>{trades.map((t) => <label key={t.id}><input type="checkbox" name="trades" value={t.id} defaultChecked={initial?.trades?.includes(t.id)} /> {t.label}</label>)}</div></fieldset>
      <label className="record-field"><span>Specialties (comma separated)</span><input className="input" name="specialties" defaultValue={initial?.specialties?.join(", ")} placeholder="drywall, cabinet refinishing" /></label>
      <label className="record-field"><span>Service areas (ZIP codes, ZIP prefixes or cities)</span><input className="input" name="areas" defaultValue={initial?.serviceAreas?.join(", ")} placeholder="22003, 220, Fairfax" /></label>
      <fieldset className="record-field person-hours"><span>Availability</span>{DAYS.map(([d, l]) => { const v = initial?.availability?.[d]; return <div key={d}><label><input type="checkbox" name={`${d}-on`} defaultChecked={Boolean(v) || (!initial && !["sat", "sun"].includes(d))} /> {l}</label><input className="input" type="time" name={`${d}-start`} defaultValue={v?.start ?? "08:00"} aria-label={`${l} start`} /><input className="input" type="time" name={`${d}-end`} defaultValue={v?.end ?? "16:30"} aria-label={`${l} end`} /></div>; })}</fieldset>
      <label className="record-field"><span>Notes</span><textarea className="input" name="notes" rows={2} defaultValue={initial?.notes ?? ""} /></label>
      <div className="btn-group"><button className="btn btn-primary" disabled={busy}>{submitLabel}</button></div>
      {error && <p role="alert" className="alert alert--error">{error}</p>}
    </form>
  );
}

export function AddPerson({ trades }: { trades: { id: string; label: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <section className="panel" style={{ marginTop: "var(--space-6)" }}>
      <div className="section-heading"><h2 className="panel-title">Add someone</h2>{!open && <button className="btn btn-secondary" onClick={() => setOpen(true)}>Add employee or subcontractor</button>}</div>
      {open && <PersonForm trades={trades} submitLabel="Add to team" onSaved={() => { setOpen(false); router.refresh(); }} />}
    </section>
  );
}
