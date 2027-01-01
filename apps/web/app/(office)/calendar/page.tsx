import { BookingQueue, type Queue } from "./booking-queue";
import Link from "next/link";
import { Invitations, type Invitation } from "./invitations";
import { apiGet } from "@/lib/server-api";
import { PageHeader } from "@/components/page-header";
import { displayAddress } from "@/lib/display";
import type { Appointment } from "@/components/appointments";
export const dynamic = "force-dynamic";

const KINDS: Record<string, string> = { visit: "Visit", estimate: "Estimate", inspection: "Inspection", follow_up: "Follow-up", delivery: "Delivery" };
function monday(d: Date) { const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x; }
const ymd = (d: Date) => d.toISOString().slice(0, 10);

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ week?: string; tech?: string; requests?:string }> }) {
  const { week, tech, requests } = await searchParams;
  const start = monday(week && /^\d{4}-\d{2}-\d{2}$/.test(week) ? new Date(week + "T12:00:00Z") : new Date());
  const days = Array.from({ length: 7 }, (_, i) => new Date(start.getTime() + i * 86400_000));
  const tenant = process.env.DEV_TENANT_ID;
  const preview = tenant && process.env.SINKUR_VISIT_PREVIEW === "1" && process.env.SINKUR_LAN !== "1";
  const offset = Math.floor(Math.min(100000, Math.max(0, Number(requests)||0))/25)*25;
  const queue = preview ? await apiGet<Queue>(`/v1/tenants/${tenant}/booking-requests?offset=${offset}`).catch(()=>null) : null;
  const invitations = preview ? await apiGet<{ items: Invitation[] }>(
    `/v1/tenants/${tenant}/visit-invitations`
  ).catch(() => null) : null;
  // Wide window so every browser time zone sees its whole week.
  const qs = new URLSearchParams({ from: new Date(start.getTime() - 86400_000).toISOString(), to: new Date(start.getTime() + 8 * 86400_000).toISOString() });
  if (tech) qs.set("technician", tech);
  const [data, staff, directory] = tenant ? await Promise.all([
    apiGet<{ items: Appointment[] }>(`/v1/tenants/${tenant}/appointments?${qs}`).catch(() => null),
    apiGet<{ items: { clerkUserId: string; role: string }[] }>(`/v1/tenants/${tenant}/staff`).catch(() => ({ items: [] })),
    apiGet<{ items: { assignmentKey: string; name: string }[] }>(`/v1/tenants/${tenant}/directory`).catch(() => ({ items: [] })),
  ]) : [null, { items: [] }, { items: [] }];
  const people = [...directory.items.map((d) => ({ key: d.assignmentKey, label: d.name })), ...staff.items.filter((m) => m.role === "technician" && !directory.items.some((d) => d.assignmentKey === m.clerkUserId)).map((m) => ({ key: m.clerkUserId, label: m.clerkUserId }))];
  const nameOf = (k: string | null) => (k ? people.find((p) => p.key === k)?.label ?? k : "unassigned");
  const items = data?.items ?? [];
  // Local-first: the server runs on the office computer, so its local time zone is the office time zone unless configured.
  const tz = process.env.SINKUR_TIME_ZONE || undefined;
  const dayOf = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: tz });
  const time = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: tz });
  const nav = (offset: number) => `/calendar?week=${ymd(new Date(start.getTime() + offset * 7 * 86400_000))}${tech ? `&tech=${encodeURIComponent(tech)}` : ""}`;
  return (
    <>
      <PageHeader title="Calendar" lead="Every booked visit, estimate and inspection. A job can have several appointments." />
      {preview && (invitations ? <Invitations items={invitations.items} /> : <p>Visit invitations unavailable.</p>)}
      {preview && (queue ? <BookingQueue queue={queue} offset={offset}/> : <p>Booking requests unavailable.</p>)}
      <div className="jobs-toolbar">
        <div className="btn-group"><Link className="btn btn-secondary" href={nav(-1)}>← Previous week</Link><Link className="btn btn-secondary" href="/calendar">This week</Link><Link className="btn btn-secondary" href={nav(1)}>Next week →</Link></div>
        <form action="/calendar" className="jobs-status">
          <input type="hidden" name="week" value={ymd(start)} />
          <select className="input" name="tech" defaultValue={tech ?? ""} aria-label="Technician"><option value="">Everyone</option>{people.map((p) => <option key={p.key} value={p.key}>{p.label}</option>)}</select>
          <button className="btn btn-secondary">Filter</button>
        </form>
      </div>
      {!data && <p className="alert alert--error">The calendar is unavailable right now.</p>}
      <div className="week-grid" aria-label={`Week of ${start.toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" })}`}>
        {days.map((d) => {
          const key = ymd(d);
          const list = items.filter((a) => dayOf(a.startsAt) === key);
          return (
            <section key={key} className="week-day">
              <h2>{d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" })}</h2>
              {list.length ? list.map((a) => (
                <Link key={a.id} href={`/jobs/${a.jobId}`} className={`week-appt week-appt--${a.status}`}>
                  <strong>{time(a.startsAt)} – {time(a.endsAt)}</strong>
                  <span>{a.customer}{a.jobRef ? ` · WO ${a.jobRef}` : ""}</span>
                  <small>{KINDS[a.kind] ?? a.kind}{` · ${nameOf(a.technicianClerkUserId)}`}{a.address ? ` · ${displayAddress(a.address)}` : ""}</small>
                </Link>
              )) : <p className="week-empty">No appointments</p>}
            </section>
          );
        })}
      </div>
    </>
  );
}
