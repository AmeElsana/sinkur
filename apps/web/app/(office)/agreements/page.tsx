import Link from "next/link";
import { apiGet } from "@/lib/server-api";
import { PageHeader } from "@/components/page-header";
import { formatMoney } from "@/lib/display";
import { AgreementTools } from "./agreement-tools";
export const dynamic = "force-dynamic";

type Schedule = { frequency: string; interval: number; anchor: string };
type Agreement = { id: string; name: string; customer: string; customerId: string; status: string; startsOn: string; endsOn: string | null; serviceSchedule: Schedule; billingSchedule: Schedule; billingAmountCents: number; upcomingService: string[]; upcomingBilling: string[] };
const describe = (s: Schedule) => `${s.interval > 1 ? `every ${s.interval} ` : ""}${s.interval > 1 ? { weekly: "weeks", monthly: "months", quarterly: "quarters", yearly: "years" }[s.frequency] : { weekly: "weekly", monthly: "monthly", quarterly: "quarterly", yearly: "yearly" }[s.frequency]} from ${s.anchor}`;

export default async function AgreementsPage() {
  const tenant = process.env.DEV_TENANT_ID;
  const [data, customers] = tenant ? await Promise.all([
    apiGet<{ items: Agreement[] }>(`/v1/tenants/${tenant}/agreements`).catch(() => null),
    apiGet<{ items: { id: string; name: string }[] }>(`/v1/tenants/${tenant}/customers?limit=100`).catch(() => ({ items: [] })),
  ]) : [null, { items: [] }];
  return (
    <>
      <PageHeader title="Recurring agreements" lead="Maintenance and service contracts. Visits and billing run on separate schedules. Nothing is created until you choose to create the work that is due, and invoices are created as drafts." />
      {!data ? <p className="alert alert--error">Agreements are unavailable right now.</p> : !data.items.length ? <p className="alert alert--muted">No agreements yet.</p> : (
        <table className="data-table">
          <thead><tr><th>Agreement</th><th>Customer</th><th>Visits</th><th>Billing</th><th>Next visit</th><th>Next bill</th></tr></thead>
          <tbody>{data.items.map((a) => (
            <tr key={a.id}>
              <td><Link href={`/agreements/${a.id}`}>{a.name}</Link>{a.status !== "active" && <span className="badge" style={{ marginLeft: 6 }}>{a.status}</span>}</td>
              <td><Link href={`/customers/${a.customerId}`}>{a.customer}</Link></td>
              <td>{describe(a.serviceSchedule)}</td>
              <td>{formatMoney(a.billingAmountCents)} {describe(a.billingSchedule)}</td>
              <td>{a.upcomingService[0] ?? "—"}</td>
              <td>{a.upcomingBilling[0] ?? "—"}</td>
            </tr>))}</tbody>
        </table>
      )}
      <AgreementTools customers={customers.items} />
    </>
  );
}
