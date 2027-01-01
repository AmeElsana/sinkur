import Link from "next/link";
import { apiGet } from "@/lib/server-api";
import { displayAddress, shortId } from "@/lib/display";
import { TaskList, type Task } from "@/components/task-list";
import { Appointments, type Appointment } from "@/components/appointments";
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
  legacyWorkOrderRef?:string|null;legacyServiceDate?:string|null;legacyDescription?:string|null;legacyHistorical?:boolean;
  priority?: string; originalWorkOrderDate?: string | null; requestedCompletionDate?: string | null;
};
type Workspace = { appointments: Appointment[]; tasks: Task[]; correspondence: { id: string; kind: string; status: string; revision: number; receivedAt: string | null; senderEmail: string | null; workOrderNumber: string | null }[]; gallery: { reportId: string; index: number; caption: string; at: string }[]; property: { id: string; line1: string; unit: string | null; city: string; state: string; postal: string } | null };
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
  let customerName: string | null = null;
  let workspace: Workspace | null = null;
  let staff: { key: string; label: string }[] = [];
  let proposal: { required: boolean; blocked: boolean; message: string | null } | null = null;
  let suggestions: { assignmentKey: string; name: string; score: number; reasons: string[] }[] = [];
  const readRole = fieldView ? "technician" : "dispatcher";
  try {
    job = await apiGet<Job>(`/v1/tenants/${tenantId}/jobs/${id}`, readRole);
    const tl = await apiGet<Timeline>(`/v1/tenants/${tenantId}/jobs/${id}/timeline`, readRole);
    timeline = tl.items;
    if (!fieldView) customerName = await apiGet<{ name: string }>(`/v1/tenants/${tenantId}/customers/${job.customerId}`, "dispatcher").then((c) => c.name, () => null);
    const inv = await apiGet<JobInvoices>(`/v1/tenants/${tenantId}/jobs/${id}/invoices`, readRole);
    invoices = inv.items;
    if (!fieldView) {
      const [ws, directory, logins, check, crew] = await Promise.all([
        apiGet<Workspace>(`/v1/tenants/${tenantId}/jobs/${id}/workspace`).catch(() => null),
        apiGet<{ items: { assignmentKey: string; name: string; kind: string }[] }>(`/v1/tenants/${tenantId}/directory`).catch(() => ({ items: [] })),
        apiGet<{ items: { clerkUserId: string; role: string }[] }>(`/v1/tenants/${tenantId}/staff`).catch(() => ({ items: [] })),
        apiGet<{ required: boolean; blocked: boolean; message: string | null }>(`/v1/tenants/${tenantId}/jobs/${id}/proposal-check`).catch(() => null),
        apiGet<{ items: { assignmentKey: string; name: string; score: number; reasons: string[] }[] }>(`/v1/tenants/${tenantId}/jobs/${id}/crew-suggestions`).catch(() => ({ items: [] })),
      ]);
      workspace = ws;
      proposal = check;
      suggestions = crew.items;
      // Directory entries by name (employees and subcontractors), plus technician logins not yet in the directory.
      const listed = new Set(directory.items.map((d) => d.assignmentKey));
      staff = [...directory.items.map((d) => ({ key: d.assignmentKey, label: d.kind === "subcontractor" ? `${d.name} (sub)` : d.name })), ...logins.items.filter((m) => m.role === "technician" && !listed.has(m.clerkUserId)).map((m) => ({ key: m.clerkUserId, label: m.clerkUserId }))];
    }
  } catch (e) {
    error = e instanceof Error ? e.message : "Failed to load job";
  }

  return (
    <>
      <Link href={fieldView ? "/my-jobs" : "/queue"} className="back-link">
        {fieldView ? "← Back to my jobs" : "← Back to queue"}
      </Link>
      <PageHeader
        title={job ? `Job ${job.legacyWorkOrderRef??shortId(job.id)}` : "Job"}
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
          {job.priority && job.priority !== "normal" && <div><dt>Priority</dt><dd><span className={job.priority === "emergency" ? "badge badge--danger" : "badge badge--warning"}>{job.priority === "emergency" ? "Emergency" : job.priority === "high" ? "High" : "Low"}</span></dd></div>}
          {job.legacyWorkOrderRef&&<div><dt>Work order</dt><dd>{job.legacyWorkOrderRef}</dd></div>}
          {job.originalWorkOrderDate && <div><dt>Original work order date</dt><dd>{job.originalWorkOrderDate}</dd></div>}
          {job.requestedCompletionDate && <div><dt>Requested completion</dt><dd>{job.requestedCompletionDate}</dd></div>}
          {workspace?.property && <div><dt>Property</dt><dd><Link href={`/properties/${workspace.property.id}`}>{displayAddress(workspace.property.line1)}{workspace.property.unit ? `, Unit ${workspace.property.unit}` : ""}</Link></dd></div>}
          {job.legacyServiceDate&&<div><dt>Service date</dt><dd>{job.legacyServiceDate.slice(0,10)}</dd></div>}
          {job.legacyDescription&&<div><dt>Work description</dt><dd>{job.legacyDescription}</dd></div>}
          <div>
            <dt>Type</dt>
            <dd style={{ textTransform: "capitalize" }}>{job.type.replaceAll("_", " ")}</dd>
          </div>
          <div>
            <dt>Customer</dt>
            <dd>
              <Link href={`/customers/${job.customerId}`} className={customerName ? undefined : "mono"}>
                {customerName ?? shortId(job.customerId)}
              </Link>
            </dd>
          </div>
        </dl>
      ) : null}
      {proposal?.message && <p className={`alert ${proposal.blocked ? "alert--error" : "alert--muted"}`} style={{ marginTop: "var(--space-4)" }}>{proposal.message}</p>}
      {job && workspace ? (
        <div className="job-workspace">
          <Appointments jobId={job.id} items={workspace.appointments} technicians={staff} suggestions={suggestions} canBook={!job.legacyHistorical && job.status !== "canceled"} />
          <TaskList tasks={workspace.tasks} jobId={job.id} propertyId={workspace.property?.id} />
          {workspace.correspondence.length > 0 && (
            <section className="panel" aria-label="Correspondence">
              <div className="section-heading"><h2 className="panel-title">Correspondence</h2><span>{workspace.correspondence.length}</span></div>
              <ul className="record-links">{workspace.correspondence.map((c) => <li key={c.id}><Link href={`/review/${c.id}`}>{c.kind.replaceAll("_", " ")}{c.revision > 1 ? ` · revision ${c.revision}` : ""}</Link> · {c.senderEmail ?? "unknown sender"}{c.receivedAt ? ` · ${c.receivedAt.slice(0, 10)}` : ""}{c.status === "duplicate" ? " · copy" : ""}</li>)}</ul>
            </section>
          )}
          {workspace.gallery.length > 0 && (
            <section className="panel" aria-label="Photos">
              <div className="section-heading"><h2 className="panel-title">Photos</h2><span>{workspace.gallery.length}</span></div>
              <div className="gallery">{workspace.gallery.map((p) => <figure key={`${p.reportId}-${p.index}`}><img src={`/api/gallery/${p.reportId}/${p.index}`} alt={p.caption || "Job photo"} loading="lazy" /><figcaption>{p.caption || new Date(p.at).toLocaleDateString()}</figcaption></figure>)}</div>
            </section>
          )}
        </div>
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
      {job?.legacyHistorical&&<p className="alert alert--muted">Imported historical record. No new invoice or scheduling action is generated from this record.</p>}
      {job && !job.legacyHistorical && !fieldView ? (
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