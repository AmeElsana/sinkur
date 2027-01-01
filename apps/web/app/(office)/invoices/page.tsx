import Link from "next/link";
import { apiGet } from "@/lib/server-api";
import { shortId } from "@/lib/display";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { CursorPager } from "@/components/cursor-pager";

const tenantId = process.env.DEV_TENANT_ID;

type InvoiceList = {
  items: { id: string; status: string; jobId: string|null; customerId: string;legacyInvoiceRef?:string|null }[];
  nextCursor?: string | null;
};

const STATUSES = ["", "draft", "issued", "partially_paid", "paid","void"] as const;

export default async function InvoicesPage({
  searchParams,
}: {
  searchParams: Promise<{ cursor?: string; status?: string; q?: string }>;
}) {
  const { cursor, status, q } = await searchParams;
  if (!tenantId) {
    return (
      <>
        <PageHeader title="Invoices" />
        <p className="alert alert--error">Set DEV_TENANT_ID in .env</p>
      </>
    );
  }

  const qs = new URLSearchParams();
  if (cursor) qs.set("cursor", cursor);
  if (status) qs.set("status", status);
  if (q?.trim()) qs.set("q", q.trim().slice(0, 80));
  qs.set("limit", "25");

  let data: InvoiceList = { items: [] };
  try {
    data = await apiGet<InvoiceList>(`/v1/tenants/${tenantId}/invoices?${qs.toString()}`);
  } catch {
    data = { items: [] };
  }

  return (
    <>
      <PageHeader title="Invoices" lead="All invoices by status, including imported opening invoices." />
      <div className="btn-group" style={{ marginBottom: "var(--space-6)" }}>
        <Link className="btn btn-secondary" href="/invoices/receipts">Payments &amp; reconciliation</Link>
        {STATUSES.map((s) => (
          <Link
            key={s || "all"}
            href={s ? `/invoices?status=${s}` : "/invoices"}
            className={status === s || (!status && !s) ? "btn btn-primary" : "btn btn-secondary"}
          >
            {s ? s.replaceAll("_", " ") : "All"}
          </Link>
        ))}
      </div>
      <form method="get" className="btn-group" style={{ marginBottom: "var(--space-4)" }} role="search">
        {status && <input type="hidden" name="status" value={status} />}
        <input className="input" style={{ maxWidth: 280 }} type="search" name="q" maxLength={80} defaultValue={q ?? ""} placeholder="Invoice number" aria-label="Search invoice number" />
        <button className="btn btn-secondary" type="submit">Search</button>
      </form>
      <table className="data-table">
        <thead>
          <tr>
            <th>Invoice</th>
            <th>Status</th>
            <th>Job</th>
            <th>Customer</th>
          </tr>
        </thead>
        <tbody>
          {data.items.map((inv) => (
            <tr key={inv.id}>
              <td>
                <Link href={`/invoices/${inv.id}`} className="mono">
                  {inv.legacyInvoiceRef??shortId(inv.id)}
                </Link>
              </td>
              <td>
                <StatusBadge status={inv.status} />
              </td>
              <td>
                {inv.jobId?<Link href={`/jobs/${inv.jobId}`} className="mono">{shortId(inv.jobId)}</Link>:<span>Opening balance</span>}
              </td>
              <td>
                <Link href={`/customers/${inv.customerId}`} className="mono">
                  {shortId(inv.customerId)}
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {data.items.length === 0 ? (
        <p className="alert alert--muted">No invoices for this filter.</p>
      ) : null}
      <CursorPager basePath="/invoices" searchParams={{ status, q }} nextCursor={data.nextCursor} />
    </>
  );
}