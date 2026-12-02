import Link from "next/link";
import { apiGet } from "@/lib/server-api";
import { shortId } from "@/lib/display";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { TimelineList } from "@/components/timeline-list";
import { JobActions } from "./job-actions";
import { FieldJobActions } from "./field-job-actions";

const tenantId = process.env.DEV_TENANT_ID;

type Job = {
  id: string;
  status: string;
  customerId: string;
  propertyId?: string | null;
  type: string;
};
type Timeline = { items: { type: string; at: string; payload?: Record<string, unknown> }[] };

export default async function JobPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const { id } = await params;
  const { view } = await searchParams;
  const fieldView = view === "field";

  if (!tenantId) {
    return (
      <>
        <PageHeader title="Job" />
        <p className="alert alert--error">Set DEV_TENANT_ID in repo-root .env</p>
      </>
    );
  }

  type JobInvoices = { items: { id: string; status: string }[] };

  let job: Job | null = null;
  let timeline: Timeline["items"] = [];
  let invoices: JobInvoices["items"] = [];
  let error: string | null = null;
  const readRole = fieldView ? "technician" : "dispatcher";
  try {
    job = await apiGet<Job>(`/v1/tenants/${tenantId}/jobs/${id}`, readRole);
    const tl = await apiGet<Timeline>(`/v1/tenants/${tenantId}/jobs/${id}/timeline`, readRole);
    timeline = tl.items;
    const inv = await apiGet<JobInvoices>(`/v1/tenants/${tenantId}/jobs/${id}/invoices`, readRole);
    invoices = inv.items;
  } catch (e) {
    error = e instanceof Error ? e.message : "Failed to load job";
  }

  return (
    <>
      <Link href={fieldView ? "/my-jobs" : "/queue"} className="back-link">
        {fieldView ? "← Back to my jobs" : "← Back to queue"}
      </Link>
      <PageHeader
        title={job ? `Job ${shortId(job.id)}` : "Job"}
        eyebrow={job ? job.type.replaceAll("_", " ") : undefined}
      />
      {error ? <p className="alert alert--error">{error}</p> : null}
      {job ? (
        <dl className="detail-grid">
          <div>
            <dt>Status</dt>
            <dd>
              <StatusBadge status={job.status} />
            </dd>
          </div>
          <div>
            <dt>Type</dt>
            <dd style={{ textTransform: "capitalize" }}>{job.type.replaceAll("_", " ")}</dd>
          </div>
          <div>
            <dt>Customer</dt>
            <dd>
              <Link href={`/customers/${job.customerId}`} className="mono">
                {shortId(job.customerId)}
              </Link>
            </dd>
          </div>
        </dl>
      ) : null}
      {invoices.length > 0 ? (
        <section style={{ marginTop: "var(--space-6)" }}>
          <h2 className="section-title">Invoices</h2>
          <ul className="invoice-lines">
            {invoices.map((inv) => (
              <li key={inv.id}>
                <Link
                  href={`/invoices/${inv.id}${fieldView ? "?view=field" : ""}`}
                  className="mono"
                >
                  {shortId(inv.id)}
                </Link>
                <StatusBadge status={inv.status} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {job ? (
        <section style={{ marginTop: "var(--space-8)" }}>
          <h2 className="section-title">Timeline</h2>
          <TimelineList items={timeline} />
        </section>
      ) : null}
      {job && fieldView ? (
        <FieldJobActions
          jobId={job.id}
          status={job.status}
          collectibleInvoiceId={
            invoices.find((i) => i.status === "issued" || i.status === "partially_paid")?.id
          }
        />
      ) : null}
      {job && !fieldView ? (
        <JobActions
          jobId={job.id}
          status={job.status}
          customerId={job.customerId}
          propertyId={job.propertyId}
          technicianClerkUserId={process.env.DEV_TECHNICIAN_CLERK_USER_ID ?? "tech_pilot_1"}
        />
      ) : null}
    </>
  );
}