import Link from "next/link";
import { apiGet } from "@/lib/server-api";
import { PageHeader } from "@/components/page-header";
import { CursorPager } from "@/components/cursor-pager";

const tenantId = process.env.DEV_TENANT_ID;

type CustomerList = {
  items: { id: string; name: string; email: string | null }[];
  nextCursor?: string | null;
};

export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ cursor?: string; q?: string }>;
}) {
  const { cursor, q } = await searchParams;
  if (!tenantId) {
    return (
      <>
        <PageHeader title="Customers" />
        <p className="alert alert--error">Set DEV_TENANT_ID in .env</p>
      </>
    );
  }

  const qs = new URLSearchParams();
  if (cursor) qs.set("cursor", cursor);
  if (q && q.length >= 2) qs.set("q", q);
  qs.set("limit", "25");

  let data: CustomerList = { items: [] };
  let error: string | null = null;
  try {
    data = await apiGet<CustomerList>(`/v1/tenants/${tenantId}/customers?${qs.toString()}`);
  } catch (e) {
    error = e instanceof Error ? e.message : "Failed to load customers";
  }

  return (
    <>
      <PageHeader
        title="Customers"
        lead="Customer directory with search and paging."
      />
      <form method="get" className="form-grid" style={{ maxWidth: 420, marginBottom: "var(--space-6)" }}>
        <div className="field">
          <label htmlFor="q">Search name</label>
          <input id="q" className="input" name="q" defaultValue={q} placeholder="At least 2 characters" />
        </div>
        <button type="submit" className="btn btn-secondary">
          Search
        </button>
      </form>
      {error ? <p className="alert alert--error">{error}</p> : null}
      <table className="data-table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Email</th>
          </tr>
        </thead>
        <tbody>
          {data.items.map((c) => (
            <tr key={c.id}>
              <td>
                <Link href={`/customers/${c.id}`}>{c.name}</Link>
              </td>
              <td>{c.email ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {data.items.length === 0 ? (
        <p className="alert alert--muted">No customers yet. Open a call from the queue.</p>
      ) : null}
      <CursorPager basePath="/customers" searchParams={{ q }} nextCursor={data.nextCursor} />
    </>
  );
}