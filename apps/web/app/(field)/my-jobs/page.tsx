import Link from "next/link";
import { apiGet } from "@/lib/server-api";

const tenantId = process.env.DEV_TENANT_ID;

type JobList = { items: { id: string; status: string }[] };

export default async function MyJobsPage() {
  if (!tenantId) {
    return <main style={{ padding: "2rem" }}>Set DEV_TENANT_ID in .env</main>;
  }

  let jobs: JobList["items"] = [];
  try {
    const data = await apiGet<JobList>(`/v1/tenants/${tenantId}/jobs`, "technician");
    jobs = data.items;
  } catch {
    jobs = [];
  }

  return (
    <main style={{ padding: "2rem" }}>
      <h1 style={{ fontSize: "1.25rem", fontWeight: 600 }}>My jobs</h1>
      <p style={{ color: "var(--text-secondary)", fontSize: "0.875rem" }}>
        Dev header: set DEV_CLERK_USER_ID to a technician membership.
      </p>
      <ul style={{ listStyle: "none", padding: 0, marginTop: "1rem" }}>
        {jobs.map((job) => (
          <li
            key={job.id}
            style={{
              border: "1px solid var(--border)",
              padding: "1rem",
              marginBottom: "0.5rem",
              minHeight: 44,
            }}
          >
            <Link href={`/jobs/${job.id}`}>
              {job.id.slice(0, 8)} — {job.status}
            </Link>
          </li>
        ))}
      </ul>
      {jobs.length === 0 ? (
        <p style={{ color: "var(--text-secondary)" }}>No assigned jobs.</p>
      ) : null}
    </main>
  );
}