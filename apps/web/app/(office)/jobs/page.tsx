import Link from "next/link";
import { apiGet } from "@/lib/server-api";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { displayAddress, formatStatus } from "@/lib/display";
import { SavedViews } from "./saved-views";
export const dynamic = "force-dynamic";

export type BoardJob = { id: string; status: string; priority: string; ref: string | null; description: string | null; historical: boolean; serviceDate: string | null; requestedCompletionDate: string | null; customerId: string; customer: string; propertyId: string | null; address: string | null; nextAppointment: string | null; openTasks: number; updatedAt: string };
type Search = { status?: string; priority?: string; q?: string; era?: string; layout?: string };
const COLUMNS = ["unscheduled", "scheduled", "en_route", "on_site", "on_hold", "completed"];
const ERAS = [["current", "Current"], ["historical", "Historical"], ["all", "All"]] as const;
const LAYOUTS = [["list", "List"], ["tile", "Tiles"], ["kanban", "Board"]] as const;

function href(s: Search, patch: Partial<Search>) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...s, ...patch })) if (v) q.set(k, v);
  const str = q.toString();
  return str ? `/jobs?${str}` : "/jobs";
}
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : null);
function Priority({ p }: { p: string }) {
  if (p === "emergency") return <span className="badge badge--danger">Emergency</span>;
  if (p === "high") return <span className="badge badge--warning">High</span>;
  return null;
}
function Card({ j }: { j: BoardJob }) {
  return (
    <article className="job-card">
      <div className="job-card-head"><Link href={`/jobs/${j.id}`}>{j.ref ? `WO ${j.ref}` : "Job"}</Link><Priority p={j.priority} /></div>
      <p className="job-card-customer">{j.customer}</p>
      {j.address && <p className="job-card-meta">{displayAddress(j.address)}</p>}
      {j.description && <p className="job-card-desc">{j.description}</p>}
      <div className="job-card-foot">
        {j.nextAppointment ? <span>Next visit {when(j.nextAppointment)}</span> : j.status === "unscheduled" ? <span>Not scheduled</span> : null}
        {j.openTasks > 0 && <span>{j.openTasks} open {j.openTasks === 1 ? "task" : "tasks"}</span>}
        {j.requestedCompletionDate && <span>Due {j.requestedCompletionDate}</span>}
      </div>
    </article>
  );
}

export default async function JobsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const s = await searchParams;
  // An explicit status filter searches every era, so "completed" is not hidden by the default "current" view.
  const era = s.era ?? (s.status ? "all" : "current");
  const layout = ["tile", "kanban"].includes(s.layout ?? "") ? s.layout! : "list";
  const tenant = process.env.DEV_TENANT_ID;
  const qs = new URLSearchParams({ limit: "300" });
  if (era !== "all") qs.set("era", era);
  for (const k of ["status", "priority", "q"] as const) if (s[k]) qs.set(k, s[k]!);
  const [data, views] = tenant ? await Promise.all([
    apiGet<{ items: BoardJob[] }>(`/v1/tenants/${tenant}/job-board?${qs}`).catch(() => null),
    apiGet<{ items: { id: string; name: string; filters: Record<string, string>; layout: string }[] }>(`/v1/tenants/${tenant}/saved-views?scope=jobs`).catch(() => ({ items: [] })),
  ]) : [null, { items: [] }];
  const items = data?.items ?? [];
  return (
    <>
      <PageHeader title="Jobs" lead="Current and historical jobs. Imported work orders keep their original reference." />
      <div className="jobs-toolbar">
        <form className="jobs-search" action="/jobs">
          {Object.entries({ era: s.era, layout: s.layout, priority: s.priority, status: s.status }).map(([k, v]) => v ? <input key={k} type="hidden" name={k} value={v} /> : null)}
          <input className="input" name="q" defaultValue={s.q} placeholder="Work order, customer, address or scope" aria-label="Search jobs" />
          <button className="btn btn-secondary">Search</button>
        </form>
        <div className="btn-group" role="group" aria-label="Layout">{LAYOUTS.map(([k, label]) => <Link key={k} className={`btn ${layout === k ? "btn-primary" : "btn-secondary"}`} href={href(s, { layout: k === "list" ? undefined : k })} aria-current={layout === k ? "true" : undefined}>{label}</Link>)}</div>
      </div>
      <div className="jobs-filters">
        <div className="btn-group" role="group" aria-label="Current or historical">{ERAS.map(([k, label]) => <Link key={k} className={`btn ${era === k ? "btn-primary" : "btn-secondary"}`} href={href(s, { era: k === "current" ? undefined : k })}>{label}</Link>)}</div>
        <div className="btn-group" role="group" aria-label="Priority">{[["", "Any priority"], ["emergency", "Emergency"], ["high", "High"]].map(([k, label]) => <Link key={k || "any"} className={`btn ${(s.priority ?? "") === k ? "btn-primary" : "btn-secondary"}`} href={href(s, { priority: k || undefined })}>{label}</Link>)}</div>
        {layout !== "kanban" && <form action="/jobs" className="jobs-status">
          {Object.entries({ era: s.era, layout: s.layout, priority: s.priority, q: s.q }).map(([k, v]) => v ? <input key={k} type="hidden" name={k} value={v} /> : null)}
          <select className="input" name="status" defaultValue={s.status ?? ""} aria-label="Status"><option value="">Any status</option>{[...COLUMNS, "canceled"].map((st) => <option key={st} value={st}>{formatStatus(st)}</option>)}</select>
          <button className="btn btn-secondary">Apply</button>
        </form>}
        <Link className="btn btn-secondary" href="/setup?import=clients">Import job history</Link>
      </div>
      <SavedViews views={views.items} current={{ ...(s.status ? { status: s.status } : {}), ...(s.priority ? { priority: s.priority } : {}), ...(s.q ? { q: s.q } : {}), ...(s.era ? { era: s.era } : {}) }} layout={layout} />
      {!data ? <p className="alert alert--error">Jobs are unavailable right now.</p> : !items.length ? <p className="alert alert--muted">No jobs match these filters.</p>
        : layout === "kanban" ? (
          <div className="kanban" role="list">
            {(era === "historical" ? ["completed", "canceled"] : COLUMNS).map((col) => {
              const list = items.filter((j) => j.status === col);
              return <section key={col} className="kanban-col" role="listitem" aria-label={formatStatus(col)}><h2>{formatStatus(col)} <span>{list.length}</span></h2>{list.map((j) => <Card key={j.id} j={j} />)}</section>;
            })}
          </div>
        ) : layout === "tile" ? (
          <div className="job-tiles">{items.map((j) => <Card key={j.id} j={j} />)}</div>
        ) : (
          <table className="data-table">
            <thead><tr><th>Work order / job</th><th>Status</th><th>Customer</th><th>Property</th><th>Next visit</th><th>Tasks</th></tr></thead>
            <tbody>{items.map((j) => (
              <tr key={j.id}>
                <td><Link href={`/jobs/${j.id}`}>{j.ref ?? "Job"}</Link> <Priority p={j.priority} />{j.description && <small style={{ display: "block" }}>{j.description}</small>}</td>
                <td><StatusBadge status={j.status} />{j.historical && <small style={{ display: "block" }}>Imported history</small>}</td>
                <td><Link href={`/customers/${j.customerId}`}>{j.customer}</Link></td>
                <td>{j.propertyId ? <Link href={`/properties/${j.propertyId}`}>{displayAddress(j.address)}</Link> : "—"}</td>
                <td>{when(j.nextAppointment) ?? (j.serviceDate ? j.serviceDate.slice(0, 10) : "—")}</td>
                <td>{j.openTasks || "—"}</td>
              </tr>))}</tbody>
          </table>
        )}
    </>
  );
}
