"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export type TodayPrefs = { modules: { id: string; hidden?: boolean }[]; briefingDismissedOn: string | null; customized: boolean };
const LABELS: Record<string, string> = { briefing: "Briefing", review: "Needs review", tasks: "Tasks", schedule: "Schedule", map: "Active jobs map", followups: "Customer follow-ups", inbox: "Project inbox", workload: "Weekly workload" };

export function TodayCustomizer({ prefs }: { prefs: TodayPrefs }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [modules, setModules] = useState(prefs.modules);
  const [saving, setSaving] = useState(false);
  const move = (i: number, d: -1 | 1) => { const next = [...modules]; const j = i + d; if (j < 0 || j >= next.length) return; [next[i], next[j]] = [next[j]!, next[i]!]; setModules(next); };
  async function save(body: unknown) {
    setSaving(true);
    await fetch("/api/ops/preferences/today", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    setSaving(false); setOpen(false); router.refresh();
  }
  if (!open) return <p className="today-customize-toggle"><button className="text-action" onClick={() => { setModules(prefs.modules); setOpen(true); }}>Customize Today</button></p>;
  return (
    <section className="panel today-customize" aria-label="Customize Today">
      <h2 className="panel-title">Customize Today</h2>
      <p className="panel-desc">Choose which sections you see and their order. This only changes your own view.</p>
      <ol className="today-customize-list">{modules.map((m, i) => (
        <li key={m.id}>
          <label><input type="checkbox" checked={!m.hidden} onChange={(e) => setModules(modules.map((x) => (x.id === m.id ? (e.target.checked ? { id: x.id } : { id: x.id, hidden: true }) : x)))} /> {LABELS[m.id] ?? m.id}</label>
          <span className="btn-group"><button className="text-action" aria-label={`Move ${LABELS[m.id]} up`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button><button className="text-action" aria-label={`Move ${LABELS[m.id]} down`} disabled={i === modules.length - 1} onClick={() => move(i, 1)}>↓</button></span>
        </li>))}</ol>
      <div className="btn-group">
        <button className="btn btn-primary" disabled={saving} onClick={() => void save({ modules })}>Save layout</button>
        {prefs.customized && <button className="btn btn-secondary" disabled={saving} onClick={() => void save({ reset: true })}>Use the preset for my trade</button>}
        <button className="btn btn-secondary" onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </section>
  );
}
