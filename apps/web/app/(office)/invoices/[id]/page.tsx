import Link from "next/link";
import { apiGet } from "@/lib/server-api";
import { formatMoney, shortId } from "@/lib/display";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { InvoiceCollectForm } from "./invoice-collect-form";

const tenantId = process.env.DEV_TENANT_ID;

type Invoice = {
  id: string;
  status: string;
  jobId: string|null;
  legacyInvoiceRef?:string|null;legacyInvoiceDate?:string|null;openingPaidCents?:number;currency?:string;
  lines: { description: string; amountCents: number }[];
};

type PaymentSummary = {
  items: { id: string; method: string; amountCents: number; status: string }[];
  totalCents: number;
  paidCents: number;
  openingPaidCents?:number;
  balanceDueCents: number;
};

export default async function InvoicePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const { id } = await params;
  const { view } = await searchParams;
  const fieldView = view === "field";
  const apiRole = fieldView ? "technician" : "dispatcher";
  if (!tenantId) {
    return (
      <>
        <PageHeader title="Invoice" />
        <p className="alert alert--error">Set DEV_TENANT_ID</p>
      </>
    );
  }

  let invoice: Invoice | null = null;
  let payments: PaymentSummary | null = null;
  try {
    invoice = await apiGet<Invoice>(`/v1/tenants/${tenantId}/invoices/${id}`, apiRole);
    payments = await apiGet<PaymentSummary>(
      `/v1/tenants/${tenantId}/invoices/${id}/payments`,
      apiRole,
    );
  } catch {
    invoice = null;
  }

  const totalCents = payments?.totalCents ?? invoice?.lines.reduce((n, l) => n + l.amountCents, 0) ?? 0;
  const paidCents = payments?.paidCents ?? 0;
  const balanceDue = payments?.balanceDueCents ?? totalCents - paidCents;

  return (
    <>
      <Link href={fieldView ? "/my-jobs" : "/queue"} className="back-link">
        {fieldView ? "← Back to my jobs" : "← Back to queue"}
      </Link>
      {invoice ? (
        <>
          <PageHeader title={`Invoice ${invoice.legacyInvoiceRef??shortId(invoice.id)}`} />
          <dl className="detail-grid">
            <div>
              <dt>Status</dt>
              <dd>
                <StatusBadge status={invoice.status} />
              </dd>
            </div>
            <div>
              <dt>Job</dt>
              <dd>
                {invoice.jobId?<Link href={`/jobs/${invoice.jobId}`} className="mono">{shortId(invoice.jobId)}</Link>:<span>Imported opening balance (no field job)</span>}
              </dd>
            </div>
            <div>
              <dt>Total</dt>
              <dd className="amount">{formatMoney(totalCents)}</dd>
            </div>
            <div>
              <dt>Paid (including opening amount)</dt>
              <dd className="amount">{formatMoney(paidCents)}</dd>
            </div>
            {invoice.legacyInvoiceRef&&<div><dt>Opening amount settled</dt><dd className="amount">{formatMoney(invoice.openingPaidCents??0)}</dd></div>}
            {invoice.legacyInvoiceDate&&<div><dt>Original invoice date</dt><dd>{invoice.legacyInvoiceDate.slice(0,10)}</dd></div>}
            <div>
              <dt>Balance due</dt>
              <dd className="amount">{formatMoney(balanceDue)}</dd>
            </div>
          </dl>

          <section style={{ marginTop: "var(--space-8)" }}>
            <h2 className="section-title">Lines</h2>
            <ul className="invoice-lines">
              {invoice.lines.map((line, i) => (
                <li key={i}>
                  <span>{line.description}</span>
                  <span className="amount">{formatMoney(line.amountCents)}</span>
                </li>
              ))}
            </ul>
          </section>

          {payments && payments.items.length > 0 ? (
            <section style={{ marginTop: "var(--space-8)" }}>
              <h2 className="section-title">Payments</h2>
              <ul className="invoice-lines">
                {payments.items.map((p) => (
                  <li key={p.id}>
                    <span style={{ textTransform: "capitalize" }}>{p.method}</span>
                    <span className="amount">{formatMoney(p.amountCents)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {invoice.status === "void" ? <p className="alert alert--muted">Void invoice; no balance can be collected.</p> : invoice.status !== "draft" ? (
            <InvoiceCollectForm
              invoiceId={invoice.id}
              balanceDueCents={balanceDue}
              canReconcile={!fieldView && process.env.DEV_ALLOW_RECONCILE_UI === "1"}
              collectRole={fieldView ? "technician" : "dispatcher"}
              allowCard={!fieldView}
            />
          ) : (
            <p className="alert alert--muted" style={{ marginTop: "var(--space-6)" }}>
              Issue this invoice from the job page before collecting.
            </p>
          )}
        </>
      ) : (
        <p className="alert alert--error" style={{ marginTop: "var(--space-4)" }}>
          Invoice not found
        </p>
      )}
    </>
  );
}