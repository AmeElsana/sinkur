"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { sendOps } from "@/lib/display";

type Created = { agreementId: string; kind: "service" | "billing"; dueOn: string };
const FREQ = [["weekly", "Weekly"], ["monthly", "Monthly"], ["quarterly", "Quarterly"], ["yearly", "Yearly"]] as const;
const in14 = () => new Date(Date.now() + 14 * 86400_000).toLocaleDateString("en-CA");

export function AgreementTools({ customers }: { customers: { id: string; name: string }[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [through, setThrough] = useState(in14());
  const [preview, setPreview] = useState<Created[] | null>(null);
  const [msg, setMsg] = useState<{ tone: "error" | "muted"; text: string } | null>(null);
  const today = new Date().toLocaleDateString("en-CA");
  return (
    <>
      <section className="panel" style={{ marginTop: "var(--space-6)" }} aria-label="Create due work">
        <h2 className="panel-title">Create due work</h2>
        <p className="panel-desc">Creates an unscheduled job (with a scheduling task) for each visit due, and a draft invoice for each billing date due. Running it again never creates duplicates. Draft invoices get a number only when you finalize them, and nothing is sent.</p>
        <div className="settings-row">
          <label className="record-field"><span>Through</span><input className="input" type="date" value={through} onChange={(e) => { setThrough(e.target.value); setPreview(null); }} /></label>
          <button className="btn btn-secondary" onClick={async () => { setMsg(null); try { setPreview((await sendOps("agreements/generate", "POST", { through, dryRun: true })).created); } catch (e) { setMsg({ tone: "error", text: e instanceof Error ? e.message : "Preview failed." }); } }}>Preview</button>
          <button className="btn btn-primary" disabled={!preview || preview.length === 0} onClick={async () => { try { const r = await sendOps("agreements/generate", "POST", { through }); setMsg({ tone: "muted", text: `Created ${r.created.filter((c: Created) => c.kind === "service").length} jobs and ${r.created.filter((c: Created) => c.kind === "billing").length} draft invoices.` }); setPreview(null); router.refresh(); } catch (e) { setMsg({ tone: "error", text: e instanceof Error ? e.message : "Could not create." }); } }}>Create {preview ? preview.length : ""} items</button>
        </div>
        {preview && <p className="panel-desc">{preview.length ? `${preview.filter((p) => p.kind === "service").length} visits and ${preview.filter((p) => p.kind === "billing").length} billing dates are due: ${preview.slice(0, 8).map((p) => `${p.kind === "service" ? "visit" : "bill"} ${p.dueOn}`).join(", ")}${preview.length > 8 ? "…" : ""}` : "Nothing is due in that period."}</p>}
        {msg && <p role={msg.tone === "error" ? "alert" : "status"} className={`alert alert--${msg.tone}`}>{msg.text}</p>}
      </section>
      <section className="panel" style={{ marginTop: "var(--space-4)" }}>
        <div className="section-heading"><h2 className="panel-title">New agreement</h2>{!open && <button className="btn btn-secondary" onClick={() => setOpen(true)}>New agreement</button>}</div>
        {open && (
          <form className="person-form" onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const sched = (p: string) => ({ frequency: f.get(`${p}-freq`), interval: Number(f.get(`${p}-interval`)), anchor: f.get(`${p}-anchor`) });
            try {
              await sendOps("agreements", "POST", { customerId: f.get("customer"), name: f.get("name"), scope: f.get("scope") || null, startsOn: f.get("startsOn"), endsOn: f.get("endsOn") || null, serviceSchedule: sched("svc"), billingSchedule: sched("bill"), billingAmountCents: Math.round(Number(f.get("amount") || 0) * 100) });
              setOpen(false); router.refresh();
            } catch (err) { setMsg({ tone: "error", text: err instanceof Error ? err.message : "Could not save." }); }
          }}>
            <label className="record-field"><span>Customer</span><select className="input" name="customer" required>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label className="record-field"><span>Name</span><input className="input" name="name" required placeholder="Quarterly common-area touch-up" /></label>
            <label className="record-field"><span>Scope</span><input className="input" name="scope" /></label>
            <label className="record-field"><span>Starts</span><input className="input" type="date" name="startsOn" required defaultValue={today} /></label>
            <label className="record-field"><span>Ends (optional)</span><input className="input" type="date" name="endsOn" /></label>
            {(["svc", "bill"] as const).map((p) => (
              <fieldset key={p} className="record-field person-hours"><span>{p === "svc" ? "Visit schedule" : "Billing schedule"}</span>
                <div style={{ gridTemplateColumns: "120px 90px 160px" }}>
                  <select className="input" name={`${p}-freq`} defaultValue={p === "svc" ? "quarterly" : "monthly"} aria-label={`${p === "svc" ? "Visit" : "Billing"} frequency`}>{FREQ.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                  <input className="input" type="number" min={1} max={52} name={`${p}-interval`} defaultValue={1} aria-label="Every" />
                  <input className="input" type="date" name={`${p}-anchor`} required defaultValue={today} aria-label="First date" />
                </div>
              </fieldset>
            ))}
            <label className="record-field"><span>Amount per bill ($)</span><input className="input" name="amount" inputMode="decimal" defaultValue="0.00" /></label>
            <div className="btn-group"><button className="btn btn-primary">Save agreement</button><button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>Cancel</button></div>
          </form>
        )}
      </section>
    </>
  );
}
