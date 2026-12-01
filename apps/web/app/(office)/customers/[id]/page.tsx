import Link from "next/link";
import { apiGet } from "@/lib/server-api";

const tenantId = process.env.DEV_TENANT_ID;

type Customer = {
  id: string;
  name: string;
  email: string | null;
  properties: { id: string; line1: string; city: string; state: string }[];
};

type Timeline = { items: { type: string; at: string; payload?: Record<string, unknown> }[] };

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  if (!tenantId) {
    return <main style={{ padding: "2rem" }}>Set DEV_TENANT_ID in .env</main>;
  }

  let customer: Customer | null = null;
  let timeline: Timeline["items"] = [];
  try {
    customer = await apiGet<Customer>(`/v1/tenants/${tenantId}/customers/${id}`);
    const tl = await apiGet<Timeline>(`/v1/tenants/${tenantId}/customers/${id}/timeline`);
    timeline = tl.items;
  } catch {
    customer = null;
  }

  return (
    <main style={{ padding: "2rem", maxWidth: 720 }}>
      <Link href="/queue">← Queue</Link>
      {customer ? (
        <>
          <h1 style={{ marginTop: "1rem", fontSize: "1.25rem", fontWeight: 600 }}>{customer.name}</h1>
          {customer.email ? <p style={{ color: "var(--text-secondary)" }}>{customer.email}</p> : null}
          <section style={{ marginTop: "1.5rem" }}>
            <h2 style={{ fontSize: "1rem", fontWeight: 600 }}>Properties</h2>
            <ul style={{ paddingLeft: "1.25rem" }}>
              {customer.properties.map((p) => (
                <li key={p.id}>
                  {p.line1}, {p.city}, {p.state}
                </li>
              ))}
            </ul>
          </section>
          <section style={{ marginTop: "1.5rem" }}>
            <h2 style={{ fontSize: "1rem", fontWeight: 600 }}>Timeline</h2>
            <ul style={{ listStyle: "none", padding: 0, marginTop: "0.5rem" }}>
              {timeline.map((e, i) => (
                <li key={i} style={{ borderTop: "1px solid var(--border)", padding: "0.5rem 0" }}>
                  <strong>{e.type}</strong>
                  <span style={{ color: "var(--text-secondary)", marginLeft: "0.5rem" }}>{e.at}</span>
                </li>
              ))}
            </ul>
          </section>
        </>
      ) : (
        <p style={{ marginTop: "1rem" }}>Customer not found.</p>
      )}
    </main>
  );
}