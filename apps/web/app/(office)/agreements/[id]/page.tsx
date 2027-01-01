import Link from "next/link";
import { apiGet } from "@/lib/server-api";
import { PageHeader } from "@/components/page-header";
import { formatMoney } from "@/lib/display";
import { AgreementStatus } from "./agreement-status";
export const dynamic = "force-dynamic";

type Schedule = { frequency: string; interval: number; anchor: string };
type Detail = { agreement: { id: string; name: string; scope: string | null; customer: string; customerId: string; status: string; version: number; startsOn: string; endsOn: string | null; serviceSchedule: Schedule; billingSchedule: Schedule; billingAmountCents: number; upcomingService: string[]; upcomingBilling: string[] }; history: { id: string; kind: string; dueOn: string; jobId: string | null; invoiceId: string | null }[] };
const freq = (s: Schedule) => `${s.frequency}${s.interval > 1 ? ` (every ${s.interval})` : ""}, starting ${s.anchor}`;

export default async function AgreementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const tenant = process.env.DEV_TENANT_ID;
  const d = tenant ? await apiGet<Detail>(`/v1/tenants/${tenant}/agreements/${encodeURIComponent(id)}`).catch(() => null) : null;
  if (!d) return <><PageHeader title="Agreement not found" /><Link href="/agreements">Back to agreements</Link></>;
  const a = d.agreement;
  return (
    <>
      <p className="page-eyebrow"><Link href="/agreements">Recurring agreements</Link></p>
      <PageHeader title={a.name} lead={`${a.customer} · ${a.status}`} />
      <dl className="detail-grid">
        <div><dt>Customer</dt><dd><Link href={`/customers/${a.customerId}`}>{a.customer}</Link></dd></div>
        <div><dt>Term</dt><dd>{a.startsOn} – {a.endsOn ?? "open-ended"}</dd></div>
        <div><dt>Visits</dt><dd>{freq(a.serviceSchedule)}</dd></div>
        <div><dt>Billing</dt><dd>{formatMoney(a.billingAmountCents)} · {freq(a.billingSchedule)}</dd></div>
        {a.scope && <div><dt>Scope</dt><dd>{a.scope}</dd></div>}
      </dl>
      <div className="job-workspace">
        <section className="panel"><h2 className="panel-title">Upcoming visits</h2>{a.upcomingService.length ? <ul className="record-links">{a.upcomingService.map((x) => <li key={x}>{x}</li>)}</ul> : <p className="panel-desc">None in the next year.</p>}</section>
        <section className="panel"><h2 className="panel-title">Upcoming billing</h2>{a.upcomingBilling.length ? <ul className="record-links">{a.upcomingBilling.map((x) => <li key={x}>{x} · {formatMoney(a.billingAmountCents)}</li>)}</ul> : <p className="panel-desc">None in the next year.</p>}</section>
        <section className="panel"><div className="section-heading"><h2 className="panel-title">Created so far</h2><span>{d.history.length}</span></div>{d.history.length ? <ul className="record-links">{d.history.map((h) => <li key={h.id}>{h.dueOn} · {h.jobId ? <Link href={`/jobs/${h.jobId}`}>visit job</Link> : h.invoiceId ? <Link href={`/invoices/${h.invoiceId}`}>draft invoice</Link> : h.kind}</li>)}</ul> : <p className="panel-desc">Nothing created yet. Use “Create due work” on the agreements page.</p>}</section>
      </div>
      <AgreementStatus id={a.id} status={a.status} version={a.version} />
    </>
  );
}
