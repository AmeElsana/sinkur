import Link from "next/link";
import { apiGet } from "@/lib/server-api";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { availabilityText, type Person } from "../shared";
import { EditPerson } from "./edit-person";
export const dynamic = "force-dynamic";

type Detail = { profile: Person; appointments: { id: string; jobId: string; startsAt: string; kind: string; status: string; customer: string; jobRef: string | null }[]; dispatchAssignments: { jobId: string; at: string | null; customer: string; jobRef: string | null; status: string }[] };
export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const tenant = process.env.DEV_TENANT_ID;
  const [d, profile] = tenant ? await Promise.all([
    apiGet<Detail>(`/v1/tenants/${tenant}/directory/${encodeURIComponent(id)}`).catch(() => null),
    apiGet<{ catalog: { trades: { id: string; label: string }[] } }>(`/v1/tenants/${tenant}/profile`).catch(() => null),
  ]) : [null, null];
  if (!d) return <><PageHeader title="Not found" /><Link href="/team">Back to Team</Link></>;
  const p = d.profile;
  const now = Date.now();
  const upcoming = d.appointments.filter((a) => Date.parse(a.startsAt) >= now && a.status !== "canceled");
  const past = d.appointments.filter((a) => Date.parse(a.startsAt) < now);
  return (
    <>
      <p className="page-eyebrow"><Link href="/team">Team</Link></p>
      <PageHeader title={p.name} lead={`${p.kind === "employee" ? "Employee" : "Subcontractor"}${p.company ? ` · ${p.company}` : ""}${p.active ? "" : " · inactive"}`} />
      <dl className="detail-grid">
        <div><dt>Email</dt><dd>{p.email ?? "—"}</dd></div>
        <div><dt>Phone</dt><dd>{p.phone ?? "—"}</dd></div>
        <div><dt>Service areas</dt><dd>{p.serviceAreas.join(", ") || "—"}</dd></div>
        <div><dt>Availability</dt><dd>{availabilityText(p.availability)}</dd></div>
        <div><dt>Specialties</dt><dd>{p.specialties.join(", ") || "—"}</dd></div>
      </dl>
      <div className="job-workspace">
        <section className="panel"><div className="section-heading"><h2 className="panel-title">Upcoming appointments</h2><span>{upcoming.length}</span></div>{upcoming.length ? <ul className="record-links">{upcoming.map((a) => <li key={a.id}><Link href={`/jobs/${a.jobId}`}>{new Date(a.startsAt).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</Link> · {a.customer}{a.jobRef ? ` · WO ${a.jobRef}` : ""} · {a.kind.replace("_", " ")}</li>)}</ul> : <p className="panel-desc">Nothing booked.</p>}</section>
        <section className="panel"><div className="section-heading"><h2 className="panel-title">Assignment history</h2><span>{past.length + d.dispatchAssignments.length}</span></div>
          {past.length + d.dispatchAssignments.length ? <ul className="record-links">
            {past.map((a) => <li key={a.id}><Link href={`/jobs/${a.jobId}`}>{a.startsAt.slice(0, 10)}</Link> · {a.customer} · {a.kind.replace("_", " ")} · {a.status}</li>)}
            {d.dispatchAssignments.map((a, i) => <li key={`${a.jobId}-${i}`}><Link href={`/jobs/${a.jobId}`}>{a.at?.slice(0, 10) ?? "Dispatch"}</Link> · {a.customer}{a.jobRef ? ` · WO ${a.jobRef}` : ""} · <StatusBadge status={a.status} /></li>)}
          </ul> : <p className="panel-desc">No assignments yet.</p>}
        </section>
      </div>
      <EditPerson person={p} trades={profile?.catalog.trades ?? []} />
    </>
  );
}
