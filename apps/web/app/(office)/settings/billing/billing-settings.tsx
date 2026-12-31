"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { sendOps } from "@/lib/display";
import { PrintableDocument } from "@/components/printable-document";

type Content = { title: string; intro: string; terms: string; footer: string; accent?: string };
export type Template = { id: string; kind: "invoice" | "proposal"; name: string; content: Content; isDefault: boolean; version: number };
type Msg = { tone: "error" | "muted"; text: string } | null;
const SAMPLE = [{ description: "Interior painting — living room (2 coats)", amountCents: 42000 }, { description: "Drywall patch and prime", amountCents: 8500 }];

export function BillingSettings({ numbering, policy, templates, defaults }: { numbering: { prefix: string; nextNumber: number; padding: number; nextPreview: string }; policy: { thresholdCents: number | null; mode: "off" | "warn" | "require" }; templates: Template[]; defaults: Record<string, Content> }) {
  const router = useRouter();
  const [msg, setMsg] = useState<Record<string, Msg>>({});
  const [editing, setEditing] = useState<Template | { id: null; kind: "invoice" | "proposal"; name: string; content: Content; isDefault: boolean; version: number } | null>(null);
  const run = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setMsg((m) => ({ ...m, [key]: null }));
    try { await fn(); setMsg((m) => ({ ...m, [key]: { tone: "muted", text: ok } })); router.refresh(); } catch (e) { setMsg((m) => ({ ...m, [key]: { tone: "error", text: e instanceof Error ? e.message : "Could not save." } })); }
  };
  const show = (key: string) => msg[key] ? <p role={msg[key]!.tone === "error" ? "alert" : "status"} className={`alert alert--${msg[key]!.tone}`}>{msg[key]!.text}</p> : null;
  return (
    <div className="stack">
      <section className="panel" aria-label="Invoice numbering">
        <h2 className="panel-title">Invoice numbering</h2>
        <p className="panel-desc">Numbers are assigned in order only when an invoice is finalized. Numbers typed by hand and imported invoice numbers are kept and skipped by the sequence. Next number: <strong>{numbering.nextPreview}</strong></p>
        <form className="settings-row" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); void run("num", () => sendOps("invoice-numbering", "PUT", { prefix: String(f.get("prefix") ?? ""), nextNumber: Number(f.get("next")), padding: Number(f.get("padding")) }), "Numbering saved."); }}>
          <label className="record-field"><span>Prefix</span><input className="input" name="prefix" defaultValue={numbering.prefix} maxLength={12} placeholder="e.g. AB-" /></label>
          <label className="record-field"><span>Next number</span><input className="input" name="next" type="number" min={1} defaultValue={numbering.nextNumber} required /></label>
          <label className="record-field"><span>Minimum digits</span><input className="input" name="padding" type="number" min={0} max={10} defaultValue={numbering.padding} /></label>
          <button className="btn btn-primary">Save numbering</button>
        </form>
        {show("num")}
      </section>
      <section className="panel" aria-label="Proposal threshold">
        <h2 className="panel-title">Proposal threshold</h2>
        <p className="panel-desc">When a job is worth more than this amount (counting every invoice on the job, so partial invoices are included), Sinkur can warn you or hold finalizing until a proposal is approved. Set it to match your own policy.</p>
        <form className="settings-row" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); const amount = String(f.get("amount") ?? "").trim(); void run("pol", () => sendOps("proposal-policy", "PUT", { thresholdCents: amount ? Math.round(Number(amount) * 100) : null, mode: f.get("mode") }), "Proposal threshold saved."); }}>
          <label className="record-field"><span>More than ($)</span><input className="input" name="amount" inputMode="decimal" defaultValue={policy.thresholdCents === null ? "" : (policy.thresholdCents / 100).toFixed(2)} placeholder="e.g. 350.00" /></label>
          <label className="record-field"><span>When over</span><select className="input" name="mode" defaultValue={policy.mode}><option value="off">Do nothing</option><option value="warn">Warn me</option><option value="require">Require an approved proposal</option></select></label>
          <button className="btn btn-primary">Save threshold</button>
        </form>
        {show("pol")}
      </section>
      <section className="panel" aria-label="Templates">
        <div className="section-heading"><h2 className="panel-title">Invoice and proposal templates</h2><span className="btn-group"><button className="btn btn-secondary" onClick={() => setEditing({ id: null, kind: "invoice", name: "", content: defaults.invoice!, isDefault: false, version: 0 })}>New invoice template</button><button className="btn btn-secondary" onClick={() => setEditing({ id: null, kind: "proposal", name: "", content: defaults.proposal!, isDefault: false, version: 0 })}>New proposal template</button></span></div>
        {templates.length ? <ul className="record-links">{templates.map((t) => <li key={t.id}><button className="text-action" onClick={() => setEditing(t)}>{t.name}</button> · {t.kind}{t.isDefault ? " · default" : ""}</li>)}</ul> : <p className="panel-desc">Using the standard templates. Create one to change the wording, terms or accent color.</p>}
        {editing && (
          <div className="template-editor">
            <form className="stack" onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const content = { title: String(f.get("title")), intro: String(f.get("intro")), terms: String(f.get("terms")), footer: String(f.get("footer")), accent: String(f.get("accent")) };
              const body = { name: String(f.get("name")), content, isDefault: f.get("isDefault") === "on" };
              void run("tpl", async () => { if (editing.id) await sendOps(`templates/${editing.id}`, "PATCH", { ...body, version: editing.version, ...(body.isDefault ? {} : { isDefault: undefined }) }); else await sendOps("templates", "POST", { ...body, kind: editing.kind }); setEditing(null); }, "Template saved.");
            }} onChange={(e) => { const f = new FormData(e.currentTarget); setEditing({ ...editing, content: { title: String(f.get("title")), intro: String(f.get("intro")), terms: String(f.get("terms")), footer: String(f.get("footer")), accent: String(f.get("accent")) } }); }}>
              <label className="record-field"><span>Template name</span><input className="input" name="name" defaultValue={editing.name} required maxLength={80} /></label>
              <label className="record-field"><span>Document title</span><input className="input" name="title" defaultValue={editing.content.title} required maxLength={60} /></label>
              <label className="record-field"><span>Opening note</span><textarea className="input" name="intro" rows={2} defaultValue={editing.content.intro} /></label>
              <label className="record-field"><span>Terms</span><textarea className="input" name="terms" rows={3} defaultValue={editing.content.terms} /></label>
              <label className="record-field"><span>Footer</span><input className="input" name="footer" defaultValue={editing.content.footer} /></label>
              <label className="record-field"><span>Accent color</span><input type="color" name="accent" defaultValue={editing.content.accent ?? "#111111"} /></label>
              <label><input type="checkbox" name="isDefault" defaultChecked={editing.isDefault} /> Use as the default {editing.kind} template</label>
              <div className="btn-group"><button className="btn btn-primary">Save template</button><button type="button" className="btn btn-secondary" onClick={() => setEditing(null)}>Cancel</button></div>
            </form>
            <div className="template-preview" aria-label="Template preview"><PrintableDocument business={{ name: "Your business" }} content={editing.content} numberLabel={editing.kind === "invoice" ? "Assigned when finalized" : "Draft"} date={null} customer={{ name: "Sample customer" }} lines={SAMPLE} draft /></div>
          </div>
        )}
        {show("tpl")}
      </section>
    </div>
  );
}
