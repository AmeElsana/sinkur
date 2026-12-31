import Link from "next/link";
import { apiGet } from "@/lib/server-api";
import { PageHeader } from "@/components/page-header";
import { AddPerson } from "./add-person";
import { availabilityText, type Person } from "./shared";
export const dynamic = "force-dynamic";

export default async function TeamPage({ searchParams }: { searchParams: Promise<{ kind?: string; active?: string }> }) {
  const { kind, active } = await searchParams;
  const tenant = process.env.DEV_TENANT_ID;
  const qs = new URLSearchParams();
  if (kind) qs.set("kind", kind);
  if (active) qs.set("active", active);
  const [data, profile] = tenant ? await Promise.all([
    apiGet<{ items: Person[] }>(`/v1/tenants/${tenant}/directory?${qs}`).catch(() => null),
    apiGet<{ catalog: { trades: { id: string; label: string }[] } }>(`/v1/tenants/${tenant}/profile`).catch(() => null),
  ]) : [null, null];
  const trades = profile?.catalog.trades ?? [];
  const label = (id: string) => trades.find((t) => t.id === id)?.label ?? id;
  return (
    <>
      <PageHeader title="Team" lead="Employees and subcontractors, with their trades, specialties, availability, service areas and assignment history." />
      <div className="btn-group" style={{ marginBottom: "var(--space-4)" }}>
        {[["", "Everyone"], ["employee", "Employees"], ["subcontractor", "Subcontractors"]].map(([k, l]) => <Link key={k || "all"} className={`btn ${(kind ?? "") === k ? "btn-primary" : "btn-secondary"}`} href={k ? `/team?kind=${k}` : "/team"}>{l}</Link>)}
        <Link className="btn btn-secondary" href={`/team?${new URLSearchParams({ ...(kind ? { kind } : {}), active: active === "all" ? "" : "all" })}`}>{active === "all" ? "Hide inactive" : "Show inactive"}</Link>
      </div>
      {!data ? <p className="alert alert--error">The team directory is unavailable right now.</p> : !data.items.length ? <p className="alert alert--muted">No one here yet. Add your employees and the subcontractors you work with.</p> : (
        <table className="data-table">
          <thead><tr><th>Name</th><th>Type</th><th>Trades and specialties</th><th>Service areas</th><th>Availability</th><th>Upcoming</th></tr></thead>
          <tbody>{data.items.map((p) => (
            <tr key={p.id}>
              <td><Link href={`/team/${p.id}`}>{p.name}</Link>{p.company && <small style={{ display: "block" }}>{p.company}</small>}{!p.active && <span className="badge">Inactive</span>}</td>
              <td>{p.kind === "employee" ? "Employee" : "Subcontractor"}</td>
              <td>{[...p.trades.map(label), ...p.specialties].join(", ") || "—"}</td>
              <td>{p.serviceAreas.join(", ") || "—"}</td>
              <td>{availabilityText(p.availability)}</td>
              <td>{p.upcomingAppointments || "—"}</td>
            </tr>))}</tbody>
        </table>
      )}
      <AddPerson trades={trades} />
    </>
  );
}
