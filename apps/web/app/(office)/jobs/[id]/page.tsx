import Link from "next/link";
import { apiGet } from "@/lib/server-api";
import { JobActions } from "./job-actions";

const tenantId = process.env.DEV_TENANT_ID;

type Job = { id: string; status: string; customerId: string; type: string };

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  if (!tenantId) {
    return (
      <main style={{ padding: "2rem" }}>
        <p>Set DEV_TENANT_ID in .env</p>
      </main>
    );
  }

  let job: Job | null = null;
  let error: string | null = null;
  try {
    job = await apiGet<Job>(`/v1/tenants/${tenantId}/jobs/${id}`);
  } catch (e) {
    error = e instanceof Error ? e.message : "Failed to load job";
  }

  return (
    <main style={{ padding: "2rem", maxWidth: 640 }}>
      <Link href="/queue" style={{ color: "var(--text-secondary)" }}>
        ← Queue
      </Link>
      <h1 style={{ marginTop: "1rem", fontSize: "1.25rem", fontWeight: 600 }}>Job</h1>
      {error ? <p style={{ color: "var(--danger)" }}>{error}</p> : null}
      {job ? (
        <dl style={{ marginTop: "1rem", display: "grid", gap: "0.5rem" }}>
          <div>
            <dt style={{ color: "var(--text-secondary)", fontSize: "0.875rem" }}>Status</dt>
            <dd>{job.status}</dd>
          </div>
          <div>
            <dt style={{ color: "var(--text-secondary)", fontSize: "0.875rem" }}>Type</dt>
            <dd>{job.type}</dd>
          </div>
          <div>
            <dt style={{ color: "var(--text-secondary)", fontSize: "0.875rem" }}>Customer</dt>
            <dd>
              <Link href={`/customers/${job.customerId}`}>{job.customerId}</Link>
            </dd>
          </div>
        </dl>
      ) : null}
      {job ? (
        <JobActions
          jobId={job.id}
          status={job.status}
          technicianClerkUserId={
            process.env.DEV_TECHNICIAN_CLERK_USER_ID ?? "tech_pilot_1"
          }
        />
      ) : null}
    </main>
  );
}