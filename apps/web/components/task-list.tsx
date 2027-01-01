"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { sendOps } from "@/lib/display";

export type Task = { id: string; title: string; notes: string | null; dueOn: string | null; status: string; completedAt: string | null; source: string; version: number; jobId: string | null; jobRef?: string | null; customer?: string | null; assigneeClerkUserId: string | null };

const today = () => new Date().toLocaleDateString("en-CA");
function due(d: string | null) {
  if (!d) return null;
  const t = today();
  const label = new Date(d + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return d < t ? { label: `Overdue · ${label}`, tone: "badge badge--danger" } : d === t ? { label: "Due today", tone: "badge badge--warning" } : { label: `Due ${label}`, tone: "badge" };
}

export function TaskList({ tasks, jobId, propertyId, showJob = false, title = "Tasks" }: { tasks: Task[]; jobId?: string; propertyId?: string; showJob?: boolean; title?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  // Optimistic status so the checkbox responds immediately; the server answer (with its new version) replaces it.
  const [local, setLocal] = useState<Record<string, { status: string; version: number; completedAt: string | null }>>({});
  const view = tasks.map((t) => (local[t.id] && local[t.id]!.version >= t.version ? { ...t, ...local[t.id] } : t));
  const open = view.filter((t) => t.status === "open");
  const done = view.filter((t) => t.status === "done");
  async function toggle(t: Task) {
    const next = t.status === "done" ? "open" : "done";
    setLocal((m) => ({ ...m, [t.id]: { status: next, version: t.version, completedAt: next === "done" ? new Date().toISOString() : null } }));
    setBusy(t.id); setError("");
    try {
      const res = await sendOps(`tasks/${t.id}`, "PATCH", { version: t.version, status: next });
      setLocal((m) => ({ ...m, [t.id]: { status: res.task.status, version: res.task.version, completedAt: res.task.completedAt } }));
      router.refresh();
    } catch (e) {
      setLocal((m) => { const copy = { ...m }; delete copy[t.id]; return copy; });
      setError(e instanceof Error ? e.message : "Could not update the task.");
    } finally { setBusy(null); }
  }
  async function act(id: string, fn: () => Promise<unknown>) {
    setBusy(id); setError("");
    try { await fn(); router.refresh(); } catch (e) { setError(e instanceof Error ? e.message : "Could not update the task."); } finally { setBusy(null); }
  }
  const row = (t: Task) => {
    const d = t.status === "open" ? due(t.dueOn) : null;
    return (
      <li key={t.id} className={`task-row${t.status === "done" ? " task-row--done" : ""}`}>
        <input type="checkbox" aria-label={`${t.status === "done" ? "Reopen" : "Complete"} ${t.title}`} checked={t.status === "done"} disabled={busy === t.id}
          onChange={() => void toggle(t)} />
        <div className="task-body">
          <span className="task-title">{t.title}</span>
          <span className="task-meta">
            {d && <span className={d.tone}>{d.label}</span>}
            {t.status === "done" && t.completedAt && <span>Completed {new Date(t.completedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>}
            {t.source !== "manual" && <span>From email</span>}
            {showJob && t.jobId && <Link href={`/jobs/${t.jobId}`}>{t.jobRef ? `WO ${t.jobRef}` : "Job"}{t.customer ? ` · ${t.customer}` : ""}</Link>}
          </span>
        </div>
        {t.source === "manual" && <button className="text-action" disabled={busy === t.id} onClick={() => void act(t.id, () => sendOps(`tasks/${t.id}`, "DELETE"))} aria-label={`Delete ${t.title}`}>Delete</button>}
      </li>
    );
  };
  return (
    <section className="panel task-panel" aria-label={title}>
      <div className="section-heading"><h2 className="panel-title">{title}</h2><span>{open.length} open</span></div>
      <form className="task-add" onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const data = new FormData(form);
        void act("new", async () => { await sendOps("tasks", "POST", { title: data.get("title"), dueOn: data.get("dueOn") || null, ...(jobId ? { jobId } : {}), ...(propertyId ? { propertyId } : {}) }); form.reset(); });
      }}>
        <input className="input" name="title" placeholder="Add a task" aria-label="New task" required maxLength={300} />
        <input className="input" type="date" name="dueOn" aria-label="Due date" />
        <button className="btn btn-secondary" disabled={busy === "new"}>Add</button>
      </form>
      {error && <p role="alert" className="alert alert--error">{error}</p>}
      {!view.length ? <p className="panel-desc">No tasks yet.</p> : (
        <>
          <ul className="task-list">{open.map(row)}</ul>
          {done.length > 0 && <><p className="task-divider">Completed</p><ul className="task-list">{done.map(row)}</ul></>}
        </>
      )}
    </section>
  );
}
