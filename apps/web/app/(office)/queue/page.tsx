import Link from "next/link";
import { apiGet } from "@/lib/server-api";
import { NewCallForm } from "./new-call-form";

const tenantId = process.env.DEV_TENANT_ID;

type JobList = { items: { id: string; status: string; customerId: string; updatedAt?: string }[] };

export default async function QueuePage() {
  if (!tenantId) {
    return (
      <main style={{ padding: "2rem" }}>
        <h1>Dispatch queue</h1>
        <p>Set <code>DEV_TENANT_ID</code> in <code>.env</code> (pilot tenant UUID).</p>
      </main>
    );
  }

  let jobs: JobList["items"] = [];
  let error: string | null = null;
  try {
    const data = await apiGet<JobList>(`/v1/tenants/${tenantId}/jobs`);
    jobs = data.items;
  } catch (e) {
    error = e instanceof Error ? e.message : "Failed to load jobs";
  }

  return (
    <main style={{ padding: "2rem" }}>
      <h1 style={{ fontSize: "1.25rem", fontWeight: 600 }}>Dispatch queue</h1>
      <NewCallForm />
      {error ? <p style={{ color: "var(--danger)" }}>{error}</p> : null}
      <table style={{ width: "100%", marginTop: "1rem", borderCollapse: "collapse" }}>
        <thead>
          <tr style={{ borderBottom: "1px solid var(--border)", textAlign: "left" }}>
            <th style={{ padding: "0.5rem 0" }}>Job</th>
            <th>Status</th>
            <th>Customer</th>
          </tr>
        </thead>
        <tbody>
          {jobs.map((job) => (
            <tr key={job.id} style={{ borderBottom: "1px solid var(--border)" }}>
              <td style={{ padding: "0.5rem 0" }}>
                <Link href={`/jobs/${job.id}`}>{job.id.slice(0, 8)}</Link>
              </td>
              <td>{job.status}</td>
              <td style={{ color: "var(--text-secondary)" }}>{job.customerId.slice(0, 8)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {jobs.length === 0 && !error ? (
        <p style={{ marginTop: "1rem", color: "var(--text-secondary)" }}>No jobs yet.</p>
      ) : null}
    </main>
  );
}