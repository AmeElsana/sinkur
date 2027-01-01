"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";

export type Item = { id: string; source: "document" | "mailbox" | "record"; priority: "urgent" | "high" | "normal"; title: string; reason: string; detail: string | null; at: string | null; href: string };
const labels = { urgent: "Urgent", high: "Check first", normal: "Review" } as const;
const tone = { urgent: "badge badge--danger", high: "badge badge--warning", normal: "badge" } as const;
const sources = { document: "Imported file", mailbox: "Email conversation", record: "From email" } as const;

export function ReviewList({ items }: { items: Item[] }) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const recordIds = (ids: string[]) => ids.filter((i) => i.startsWith("record:")).map((i) => i.slice(7));
  async function bulk(action: "accept" | "reject") {
    setBusy(true); setMessage("");
    try {
      const res = await fetch("/api/records/bulk", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ids: recordIds(selected), action }) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message ?? json.error);
      const skipped = json.results.filter((r: { ok: boolean }) => !r.ok).length;
      setMessage(`${json.succeeded} ${action === "accept" ? "accepted" : "marked not a job"}${skipped ? `; ${skipped} need individual review (warnings, money, revisions or missing details)` : ""}.`);
      setSelected([]);
      router.refresh();
    } catch (e) { setMessage(e instanceof Error ? e.message : "Bulk action failed."); } finally { setBusy(false); }
  }
  if (!items.length) return <p className="alert alert--muted">Nothing needs review right now.</p>;
  const selectable = items.filter((i) => i.source === "record");
  return (
    <>
      {selectable.length > 0 && (
        <div className="btn-group review-bulk">
          <label><input type="checkbox" checked={selected.length === selectable.length} onChange={(e) => setSelected(e.target.checked ? selectable.map((i) => i.id) : [])} /> Select all from email ({selectable.length})</label>
          <button className="btn btn-secondary" disabled={busy || !selected.length} onClick={() => void bulk("accept")}>Accept selected</button>
          <button className="btn btn-secondary" disabled={busy || !selected.length} onClick={() => void bulk("reject")}>Not jobs</button>
          <small>Bulk accept only applies to plain requests with no warnings and no amounts; everything else stays for individual review.</small>
        </div>
      )}
      {message && <p role="status" className="alert alert--muted">{message}</p>}
      <ul className="review-list">
        {items.map((i) => (
          <li key={i.id} className="review-item">
            <span className="review-select">{i.source === "record" && <input type="checkbox" aria-label={`Select ${i.title}`} checked={selected.includes(i.id)} onChange={(e) => setSelected(e.target.checked ? [...selected, i.id] : selected.filter((x) => x !== i.id))} />}<span className={tone[i.priority]}>{labels[i.priority]}</span></span>
            <div>
              <h3>{i.title}</h3>
              <p>{i.reason}</p>
              <p>{sources[i.source]}{i.detail ? ` · ${i.detail}` : ""}{i.at ? ` · ${i.at.slice(0, 10)}` : ""}</p>
            </div>
            <Link className="btn btn-secondary" href={i.href}>Review</Link>
          </li>
        ))}
      </ul>
    </>
  );
}
