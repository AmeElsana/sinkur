import Link from "next/link";
import { apiGet } from "@/lib/server-api";
import { PageHeader } from "@/components/page-header";
export const dynamic = "force-dynamic";
type Item = { id: string; source: "document" | "mailbox" | "record"; priority: "urgent" | "high" | "normal"; title: string; reason: string; detail: string | null; at: string | null; href: string };
const labels = { urgent: "Urgent", high: "Check first", normal: "Review" } as const;
const tone = { urgent: "badge badge--danger", high: "badge badge--warning", normal: "badge" } as const;
const sources = { document: "Imported file", mailbox: "Email conversation", record: "Extracted record" } as const;
export default async function ReviewPage({ searchParams }: { searchParams: Promise<{ priority?: string }> }) {
  const tenant = process.env.DEV_TENANT_ID;
  const { priority } = await searchParams;
  const data = tenant ? await apiGet<{ items: Item[]; count: number }>(`/v1/tenants/${tenant}/review`).catch(() => null) : null;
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
      {items.length ? (
        <ul className="review-list">
          {items.map((i) => (
            <li key={i.id} className="review-item">
              <span className={tone[i.priority]}>{labels[i.priority]}</span>
              <div>
                <h3>{i.title}</h3>
                <p>{i.reason}</p>
                <p>{sources[i.source]}{i.detail ? ` · ${i.detail}` : ""}{i.at ? ` · ${i.at.slice(0, 10)}` : ""}</p>
              </div>
              <Link className="btn btn-secondary" href={i.href}>Review</Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="alert alert--muted">Nothing needs review right now.</p>
      )}
    </>
  );
}
