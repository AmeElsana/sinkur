import Link from "next/link";
import { apiGet } from "@/lib/server-api";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { TaskList, type Task } from "@/components/task-list";
import { displayAddress } from "@/lib/display";
import type { Appointment } from "@/components/appointments";
export const dynamic = "force-dynamic";

type J = { id: string; status: string; priority: string; ref: string | null; description: string | null; serviceDate: string | null; updatedAt: string };
type Detail = { property: { id: string; line1: string; unit: string | null; city: string; state: string; postal: string; customerId: string }; customer: string; siblings: { id: string; unit: string | null }[]; sameUnitOtherCustomers: { propertyId: string; customerId: string; customer: string }[]; currentJobs: J[]; historicalJobs: J[]; appointments: Appointment[]; tasks: Task[]; correspondence: { id: string; kind: string; status: string; workOrderNumber: string | null; receivedAt: string | null; senderEmail: string | null }[]; gallery: { reportId: string; index: number; caption: string; at: string }[] };

function Jobs({ title, jobs }: { title: string; jobs: J[] }) {
  return (
    <section className="panel"><div className="section-heading"><h2 className="panel-title">{title}</h2><span>{jobs.length}</span></div>
      {jobs.length ? <table className="data-table"><thead><tr><th>Work order</th><th>Status</th><th>Scope</th><th>Date</th></tr></thead><tbody>{jobs.map((j) => <tr key={j.id}><td><Link href={`/jobs/${j.id}`}>{j.ref ?? "Job"}</Link></td><td><StatusBadge status={j.status} /></td><td>{j.description ?? "—"}</td><td>{(j.serviceDate ?? j.updatedAt).slice(0, 10)}</td></tr>)}</tbody></table> : <p className="panel-desc">None.</p>}
    </section>
  );
}

export default async function PropertyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const tenant = process.env.DEV_TENANT_ID;
  const d = tenant ? await apiGet<Detail>(`/v1/tenants/${tenant}/properties/${encodeURIComponent(id)}`).catch(() => null) : null;
  if (!d) return <><PageHeader title="Property not found" /><Link href="/properties">Back to the Property Book</Link></>;
  const p = d.property;
  const upcoming = d.appointments.filter((a) => a.status !== "canceled" && new Date(a.endsAt) >= new Date());
  return (
    <>
      <p className="page-eyebrow"><Link href="/properties">Property Book</Link></p>
      <PageHeader title={`${displayAddress(p.line1)}${p.unit ? `, Unit ${p.unit}` : ""}`} lead={[displayAddress(p.city), p.state, p.postal].filter(Boolean).join(", ")} />
      <p className="panel-desc">Customer: <Link href={`/customers/${p.customerId}`}>{d.customer}</Link>{d.siblings.length > 0 && <> · Other units in this building: {d.siblings.map((s, i) => <span key={s.id}>{i ? ", " : ""}<Link href={`/properties/${s.id}`}>{s.unit ? `Unit ${s.unit}` : "Building"}</Link></span>)}</>}</p>
      {d.sameUnitOtherCustomers.length > 0 && <p className="alert alert--muted">This unit is also on file under {d.sameUnitOtherCustomers.length === 1 ? "another customer" : `${d.sameUnitOtherCustomers.length} other customers`}: {d.sameUnitOtherCustomers.slice(0, 5).map((o, i) => <span key={o.propertyId}>{i ? ", " : ""}<Link href={`/customers/${o.customerId}`}>{o.customer}</Link></span>)}{d.sameUnitOtherCustomers.length > 5 ? "…" : ""}. These may be duplicate customer records.</p>}
      <div className="job-workspace">
        <Jobs title="Current jobs" jobs={d.currentJobs} />
        <section className="panel"><div className="section-heading"><h2 className="panel-title">Upcoming appointments</h2><span>{upcoming.length}</span></div>{upcoming.length ? <ul className="record-links">{upcoming.map((a) => <li key={a.id}><Link href={`/jobs/${a.jobId}`}>{new Date(a.startsAt).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</Link> · {a.kind.replace("_", " ")}{a.technicianClerkUserId ? ` · ${a.technicianClerkUserId}` : ""}</li>)}</ul> : <p className="panel-desc">Nothing booked.</p>}</section>
        <TaskList tasks={d.tasks} propertyId={p.id} title="Property tasks" />
        <Jobs title="Job history" jobs={d.historicalJobs} />
        <section className="panel"><div className="section-heading"><h2 className="panel-title">Correspondence</h2><span>{d.correspondence.length}</span></div>{d.correspondence.length ? <ul className="record-links">{d.correspondence.map((c) => <li key={c.id}><Link href={`/review/${c.id}`}>{c.kind.replaceAll("_", " ")}{c.workOrderNumber ? ` ${c.workOrderNumber}` : ""}</Link> · {c.senderEmail ?? ""}{c.receivedAt ? ` · ${c.receivedAt.slice(0, 10)}` : ""}</li>)}</ul> : <p className="panel-desc">No email linked yet.</p>}</section>
        {d.gallery.length > 0 && <section className="panel"><div className="section-heading"><h2 className="panel-title">Photos</h2><span>{d.gallery.length}</span></div><div className="gallery">{d.gallery.map((g) => <figure key={`${g.reportId}-${g.index}`}><img src={`/api/gallery/${g.reportId}/${g.index}`} alt={g.caption || "Property photo"} loading="lazy" /><figcaption>{g.caption || new Date(g.at).toLocaleDateString()}</figcaption></figure>)}</div></section>}
      </div>
    </>
  );
}
