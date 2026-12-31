"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { sendOps } from "@/lib/display";

export type Appointment = { id: string; jobId: string; startsAt: string; endsAt: string; kind: string; status: string; technicianClerkUserId: string | null; notes: string | null; version: number; customer?: string; jobRef?: string | null; address?: string | null };
const KINDS: Record<string, string> = { visit: "Visit", estimate: "Estimate", inspection: "Inspection", follow_up: "Follow-up", delivery: "Delivery" };
const fmt = (iso: string) => new Date(iso).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

export function Appointments({ jobId, items, technicians, canBook, suggestions = [] }: { jobId: string; items: Appointment[]; technicians: { key: string; label: string }[]; canBook: boolean; suggestions?: { assignmentKey: string; name: string; score: number; reasons: string[] }[] }) {
  const nameOf = (k: string | null) => (k ? technicians.find((t) => t.key === k)?.label ?? k : "unassigned");
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "muted"; text: string } | null>(null);
  const upcoming = items.filter((a) => a.status !== "canceled");
  async function run(fn: () => Promise<{ conflicts?: { startsAt: string; customer: string }[] }>, ok: string) {
    setBusy(true); setMessage(null);
    try {
      const res = await fn();
      const c = res.conflicts ?? [];
      setMessage(c.length ? { tone: "error", text: `${ok} Note: the technician is also booked ${c.map((x) => `${fmt(x.startsAt)} (${x.customer})`).join(", ")}.` } : { tone: "muted", text: ok });
      router.refresh();
    } catch (e) { setMessage({ tone: "error", text: e instanceof Error ? e.message : "Could not save the appointment." }); } finally { setBusy(false); }
  }
  return (
    <section className="panel" aria-label="Appointments">
      <div className="section-heading"><h2 className="panel-title">Appointments</h2><span>{upcoming.length}</span></div>
      <p className="panel-desc">A job can have several visits. Booking a visit does not change the job's status.</p>
      {items.length > 0 && <ul className="appt-list">{items.map((a) => (
        <li key={a.id} className={a.status === "canceled" ? "appt appt--canceled" : "appt"}>
          <div><strong>{fmt(a.startsAt)} – {time(a.endsAt)}</strong><span>{KINDS[a.kind] ?? a.kind}{` · ${nameOf(a.technicianClerkUserId)}`} · {a.status}</span>{a.notes && <small>{a.notes}</small>}</div>
          {canBook && a.status !== "canceled" && a.status !== "done" && <span className="btn-group">
            {a.status === "planned" && <button className="text-action" disabled={busy} onClick={() => void run(() => sendOps(`appointments/${a.id}`, "PATCH", { version: a.version, status: "confirmed" }), "Confirmed.")}>Confirm</button>}
            <button className="text-action" disabled={busy} onClick={() => void run(() => sendOps(`appointments/${a.id}`, "PATCH", { version: a.version, status: "done" }), "Marked done.")}>Done</button>
            <button className="text-action" disabled={busy} onClick={() => void run(() => sendOps(`appointments/${a.id}`, "PATCH", { version: a.version, status: "canceled" }), "Canceled.")}>Cancel</button>
          </span>}
        </li>))}</ul>}
      {canBook && (
        <form className="appt-form" onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const start = new Date(`${f.get("date")}T${f.get("time")}`);
          const end = new Date(start.getTime() + Number(f.get("hours")) * 3600_000);
          void run(() => sendOps(`jobs/${jobId}/appointments`, "POST", { startsAt: start.toISOString(), endsAt: end.toISOString(), kind: f.get("kind"), technicianClerkUserId: f.get("tech") || null, notes: f.get("notes") || null }), "Appointment booked.");
        }}>
          <label>Date<input className="input" type="date" name="date" required /></label>
          <label>Start<input className="input" type="time" name="time" required defaultValue="09:00" /></label>
          <label>Hours<select className="input" name="hours" defaultValue="2">{[0.5, 1, 2, 3, 4, 6, 8].map((h) => <option key={h} value={h}>{h}</option>)}</select></label>
          <label>Type<select className="input" name="kind">{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label>Technician<select className="input" name="tech"><option value="">Unassigned</option>{technicians.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</select></label>
          <label className="appt-notes">Notes<input className="input" name="notes" maxLength={2000} /></label>
          <button className="btn btn-primary" disabled={busy}>Book appointment</button>
        </form>
      )}
      {canBook && suggestions.length > 0 && (
        <details className="crew-suggestions"><summary>Suggested crew</summary>
          <ul className="record-links">{suggestions.slice(0, 5).map((s) => <li key={s.assignmentKey}><strong>{s.name}</strong> · {s.reasons.join(" · ") || "No specific match"}</li>)}</ul>
        </details>
      )}
      {message && <p role={message.tone === "error" ? "alert" : "status"} className={`alert alert--${message.tone}`}>{message.text}</p>}
    </section>
  );
}
