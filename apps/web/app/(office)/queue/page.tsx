import Link from "next/link";
import { Suspense } from "react";
import { apiGet } from "@/lib/server-api";
import { shortId } from "@/lib/display";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { NewCallForm } from "./new-call-form";
import { ThinEstimateForm } from "./thin-estimate-form";
import { QueueSearch } from "./queue-search";
import { CursorPager } from "@/components/cursor-pager";

const tenantId = process.env.DEV_TENANT_ID;

type JobList = {
  items: { id: string; status: string; customerId: string; updatedAt?: string }[];
  nextCursor?: string | null;
};
type SearchResult = {
  customers: { id: string; name: string }[];
  jobs: { id: string; status: string; customerName?: string }[];
};

export default async function QueuePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; cursor?: string }>;
}) {
  const { q, cursor } = await searchParams;
  if (!tenantId) {
    return (
      <>
        <PageHeader title="Dispatch queue" />
        <p className="alert alert--error">
          Set <code>DEV_TENANT_ID</code> in repo-root <code>.env</code> (pilot tenant UUID).
        </p>
      </>
    );
  }

  let jobs: JobList["items"] = [];
  let nextCursor: string | null | undefined;
  let search: SearchResult | null = null;
  let error: string | null = null;
  try {
    const jobQs = new URLSearchParams({ limit: "25" });
    if (cursor) jobQs.set("cursor", cursor);
    const data = await apiGet<JobList>(`/v1/tenants/${tenantId}/jobs?${jobQs.toString()}`);
    jobs = data.items;
    nextCursor = data.nextCursor;
    if (q && q.length >= 2) {
      search = await apiGet<SearchResult>(
        `/v1/tenants/${tenantId}/search?q=${encodeURIComponent(q)}&limit=15`,
      );
    }
  } catch (e) {
    error = e instanceof Error ? e.message : "Failed to load jobs";
  }

  return (
    <>
      <PageHeader
        title="Dispatch queue"
        lead="Open new calls, convert approved estimates, and triage open jobs."
      />
      <Suspense fallback={null}>
        <QueueSearch defaultQuery={q ?? ""} />
      </Suspense>
      {search ? (
        <section className="panel" style={{ marginBottom: "var(--space-6)" }}>
          <p className="panel-title">Search results</p>
          {search.customers.length > 0 ? (
            <ul className="invoice-lines">
              {search.customers.map((c) => (
                <li key={c.id}>
                  <Link href={`/customers/${c.id}`}>{c.name}</Link>
                </li>
              ))}
            </ul>
          ) : null}
          {search.jobs.length > 0 ? (
            <ul className="invoice-lines" style={{ marginTop: "var(--space-3)" }}>
              {search.jobs.map((j) => (
                <li key={j.id}>
                  <Link href={`/jobs/${j.id}`}>
                    {shortId(j.id)} — {j.customerName ?? "Job"}
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
          {search.customers.length === 0 && search.jobs.length === 0 ? (
            <p className="alert alert--muted table-empty">No matches for “{q}”.</p>
          ) : null}
        </section>
      ) : null}
      <div className="queue-layout">
        <div className="stack">
          <NewCallForm />
          <ThinEstimateForm />
        </div>
        <section>
          {error ? <p className="alert alert--error">{error}</p> : null}
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Job</th>
                  <th>Status</th>
                  <th>Customer</th>
                </tr>
              </thead>
              <tbody>
                {jobs.map((job) => (
                  <tr key={job.id}>
                    <td>
                      <Link href={`/jobs/${job.id}`}>{shortId(job.id)}</Link>
                    </td>
                    <td>
                      <StatusBadge status={job.status} />
                    </td>
                    <td>
                      <Link href={`/customers/${job.customerId}`} className="mono">
                        {shortId(job.customerId)}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {jobs.length === 0 && !error ? (
              <p className="alert alert--muted table-empty">
                No jobs yet. Use a form on the left to open one.
              </p>
            ) : null}
          </div>
          <p className="page-eyebrow" style={{ marginTop: "var(--space-3)" }}>
            {jobs.length} job{jobs.length === 1 ? "" : "s"} on this page
          </p>
          <CursorPager basePath="/queue" searchParams={{ q }} nextCursor={nextCursor} />
        </section>
      </div>
    </>
  );
}