"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { sendOps } from "@/lib/display";

type View = { id: string; name: string; filters: Record<string, string>; layout: string };
const link = (v: View) => { const q = new URLSearchParams(v.filters); if (v.layout !== "list") q.set("layout", v.layout); const s = q.toString(); return s ? `/jobs?${s}` : "/jobs"; };

export function SavedViews({ views, current, layout }: { views: View[]; current: Record<string, string>; layout: string }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  return (
    <div className="saved-views" aria-label="Saved filters">
      <span className="saved-views-label">Saved filters</span>
      {views.map((v) => <span key={v.id} className="saved-view"><Link href={link(v)}>{v.name}</Link><button className="text-action" aria-label={`Remove saved filter ${v.name}`} onClick={async () => { await sendOps(`saved-views/${v.id}`, "DELETE").catch(() => null); router.refresh(); }}>×</button></span>)}
      {saving ? (
        <form className="saved-view-form" onSubmit={async (e) => {
          e.preventDefault();
          const name = String(new FormData(e.currentTarget).get("name") ?? "");
          try { await sendOps("saved-views", "POST", { name, filters: current, layout }); setSaving(false); setError(""); router.refresh(); } catch (err) { setError(err instanceof Error ? err.message : "Could not save."); }
        }}>
          <input className="input" name="name" placeholder="Name this filter" aria-label="Saved filter name" required maxLength={60} autoFocus />
          <button className="btn btn-secondary">Save</button>
          <button type="button" className="text-action" onClick={() => setSaving(false)}>Cancel</button>
        </form>
      ) : <button className="text-action" onClick={() => setSaving(true)}>Save current filter</button>}
      {error && <span role="alert" className="alert alert--error">{error}</span>}
    </div>
  );
}
