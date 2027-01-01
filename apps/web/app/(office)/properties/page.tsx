import Link from "next/link";
import { apiGet } from "@/lib/server-api";
import { PageHeader } from "@/components/page-header";
import { displayAddress } from "@/lib/display";
export const dynamic = "force-dynamic";

type Unit = { id: string; unit: string | null; customer: string; customerId: string; jobs: number; openJobs: number; lastActivity: string | null };
type Building = { key: string; line1: string; city: string; state: string; postal: string; units: Unit[]; openJobs: number; jobs: number; lastActivity: string | null };

export default async function PropertyBook({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  const tenant = process.env.DEV_TENANT_ID;
  const data = tenant ? await apiGet<{ buildings: Building[]; properties: number }>(`/v1/tenants/${tenant}/property-book${q ? `?q=${encodeURIComponent(q)}` : ""}`).catch(() => null) : null;
  return (
    <>
      <PageHeader title="Property Book" lead="Every service address, grouped by building. Each apartment or unit keeps its own history." />
      <form className="jobs-search" action="/properties"><input className="input" name="q" defaultValue={q} placeholder="Street, city, ZIP or customer" aria-label="Search properties" /><button className="btn btn-secondary">Search</button></form>
      {!data ? <p className="alert alert--error">The Property Book is unavailable right now.</p> : !data.buildings.length ? <p className="alert alert--muted">No properties yet. They are added when you accept work orders or add a property to a customer.</p> : (
        <div className="property-book">
          {data.buildings.map((b) => (
            <section key={b.key} className="panel property-building">
              <div className="section-heading"><h2 className="panel-title">{displayAddress(b.line1)}</h2><span>{[displayAddress(b.city), b.state, b.postal].filter(Boolean).join(", ")}</span></div>
              <p className="panel-desc">{b.units.length > 1 ? `${b.units.length} units · ` : ""}{b.openJobs} open of {b.jobs} {b.jobs === 1 ? "job" : "jobs"}{b.lastActivity ? ` · last activity ${b.lastActivity.slice(0, 10)}` : ""}</p>
              <ul className="record-links">{b.units.map((u) => <li key={u.id}><Link href={`/properties/${u.id}`}>{u.unit ? `Unit ${u.unit}` : "Whole property"}</Link> · {u.customer} · {u.openJobs ? `${u.openJobs} open` : "no open jobs"}</li>)}</ul>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
