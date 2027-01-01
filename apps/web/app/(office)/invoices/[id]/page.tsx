import Link from "next/link";
import { apiGet } from "@/lib/server-api";
import { formatMoney, shortId } from "@/lib/display";
import { PageHeader } from "@/components/page-header";
import { InvoiceFinalize } from "./invoice-finalize";
import { StatusBadge } from "@/components/status-badge";
import { InvoiceCollectForm } from "./invoice-collect-form";

const tenantId = process.env.DEV_TENANT_ID;

type Invoice = {
  id: string;
  status: string;
  jobId: string|null;
  legacyInvoiceRef?:string|null;number?:string|null;numberSource?:string|null;legacyInvoiceDate?:string|null;openingPaidCents?:number;currency?:string;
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
          <PageHeader title={invoice.number ? `Invoice ${invoice.number}` : invoice.legacyInvoiceRef ? `Invoice ${invoice.legacyInvoiceRef}` : invoice.status === "draft" ? "Draft invoice" : `Invoice ${shortId(invoice.id)}`} />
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

          {!fieldView && balanceDue > 0 && ["issued","partially_paid"].includes(invoice.status) && (
            <Link className="btn btn-secondary" href={`/invoices/receipts?invoice=${invoice.id}`}>Record ACH, check, wire or cash</Link>
          )}
          {payments && payments.items.length > 0 ? (
            <section style={{ marginTop: "var(--space-8)" }}>
              <h2 className="section-title">Payments</h2>
              <ul className="invoice-lines">
                {payments.items.map((p) => (
                  <li key={p.id}>
                    <span style={{ textTransform: "capitalize" }}>{p.method}{p.status === "reversed" ? " · Reversed" : ""}</span>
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
          ) : fieldView ? (
            <p className="alert alert--muted" style={{ marginTop: "var(--space-6)" }}>
              The office finalizes this invoice before it can be collected.
            </p>
          ) : (
            <DraftControls invoiceId={invoice.id} number={invoice.number ?? null} />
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
async function DraftControls({ invoiceId, number }: { invoiceId: string; number: string | null }) {
  const tenant = process.env.DEV_TENANT_ID!;
  const [numbering, preview] = await Promise.all([
    apiGet<{ nextPreview: string }>(`/v1/tenants/${tenant}/invoice-numbering`).catch(() => ({ nextPreview: "next number" })),
    apiGet<{ proposal: { message: string | null; blocked: boolean } | null }>(`/v1/tenants/${tenant}/invoices/${invoiceId}/preview`).catch(() => null),
  ]);
  return <InvoiceFinalize invoiceId={invoiceId} number={number} nextPreview={numbering.nextPreview} proposalMessage={preview?.proposal?.message ?? null} blocked={preview?.proposal?.blocked ?? false} />;
}
