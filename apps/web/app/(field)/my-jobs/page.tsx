import Link from "next/link";
import { apiGet } from "@/lib/server-api";
import { shortId } from "@/lib/display";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";

export const dynamic = "force-dynamic";
const tenantId = process.env.DEV_TENANT_ID;

type JobList = { items: { id: string; status: string }[] };

export default async function MyJobsPage() {
  if (!tenantId) {
    return (
      <>
        <PageHeader title="My jobs" />
        <p className="alert alert--error">Set DEV_TENANT_ID in .env</p>
      </>
    );
  }

  let jobs: JobList["items"] = [];
  try {
    const data = await apiGet<JobList>(`/v1/tenants/${tenantId}/jobs`, "technician");
    jobs = data.items;
  } catch {
    jobs = [];
  }

  return (
    <>
      <PageHeader
        title="My jobs"
        lead="Assigned work for the signed-in technician. Open a job to update status."
      />
      <ul className="job-cards">
        {jobs.map((job) => (
          <li key={job.id} className="job-card">
            <Link href={`/jobs/${job.id}?view=field`}>
              <span className="mono">{shortId(job.id)}</span>
              <StatusBadge status={job.status} />
            </Link>
          </li>
        ))}
      </ul>
      {jobs.length === 0 ? (
        <p className="alert alert--muted" style={{ marginTop: "var(--space-4)" }}>
          No assigned jobs.
        </p>
      ) : null}
    </>
  );
}