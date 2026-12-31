import Link from "next/link";
import { apiGet } from "@/lib/server-api";
import { PageHeader } from "@/components/page-header";
import { ReviewList, type Item } from "./list";
export const dynamic = "force-dynamic";
type Summary = { hours: number; newRecords: number; filteredPersonalOrMarketing: number; duplicatesCollapsed: number; awaitingReview: number; urgentAwaiting: number; reviewedInPeriod: number };
export default async function ReviewPage({ searchParams }: { searchParams: Promise<{ priority?: string }> }) {
  const tenant = process.env.DEV_TENANT_ID;
  const { priority } = await searchParams;
  const [data, summary] = tenant ? await Promise.all([apiGet<{ items: Item[]; count: number }>(`/v1/tenants/${tenant}/review`).catch(() => null), apiGet<Summary>(`/v1/tenants/${tenant}/records/summary`).catch(() => null)]) : [null, null];
  if (!data) return <><PageHeader title="Needs review" /><p className="alert alert--error">The review queue could not load. Check that the local API is running.</p></>;
  const filter = priority === "urgent" || priority === "high" ? priority : null;
  const items = filter ? data.items.filter((i) => i.priority === filter) : data.items;
  return (
    <>
      <PageHeader title="Needs review" lead="Sinkur holds anything it is unsure about here instead of guessing. Nothing becomes a job, invoice or customer until you confirm it." />
      <nav className="review-filters" aria-label="Filter review items">
        <Link className="btn btn-secondary" href="/review" aria-current={!filter ? "page" : undefined}>All ({data.count})</Link>
        <Link className="btn btn-secondary" href="/review?priority=urgent" aria-current={filter === "urgent" ? "page" : undefined}>Urgent ({data.items.filter((i) => i.priority === "urgent").length})</Link>
        <Link className="btn btn-secondary" href="/review?priority=high" aria-current={filter === "high" ? "page" : undefined}>Check first ({data.items.filter((i) => i.priority === "high").length})</Link>
      </nav>
      {summary && (summary.newRecords > 0 || summary.filteredPersonalOrMarketing > 0) && (
        <section className="panel review-summary" aria-label="Last 24 hours">
          <h2 className="panel-title">Last 24 hours</h2>
          <p className="panel-desc">{summary.newRecords} new from email · {summary.duplicatesCollapsed} duplicates combined · {summary.filteredPersonalOrMarketing} personal or marketing filtered · {summary.reviewedInPeriod} reviewed{summary.urgentAwaiting ? ` · ${summary.urgentAwaiting} emergencies waiting` : ""}</p>
        </section>
      )}
      <ReviewList items={items} />
    </>
  );
}
