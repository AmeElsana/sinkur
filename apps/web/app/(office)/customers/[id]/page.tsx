import Link from "next/link";
import { apiGet } from "@/lib/server-api";
import { PageHeader } from "@/components/page-header";
import { TimelineList } from "@/components/timeline-list";
import { AddPropertyForm, CustomerEditForm, CustomerNoteForm } from "./customer-forms";

const tenantId = process.env.DEV_TENANT_ID;

type Customer = {
  id: string;
  name: string;
  email: string | null;
  phones?: string[];
  properties: { id: string; line1: string; city: string; state: string }[];
};

type Timeline = { items: { type: string; at: string; payload?: Record<string, unknown> }[] };

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  if (!tenantId) {
    return (
      <>
        <PageHeader title="Customer" />
        <p className="alert alert--error">Set DEV_TENANT_ID in .env</p>
      </>
    );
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
    <>
      <Link href="/customers" className="back-link">
        ← Back to customers
      </Link>
      {customer ? (
        <>
          <PageHeader title={customer.name} lead={customer.email ?? undefined} />
          <section style={{ marginTop: "var(--space-6)" }}>
            <h2 className="section-title">Properties</h2>
            <ul className="timeline">
              {customer.properties.map((p) => (
                <li key={p.id}>
                  <span>
                    {p.line1}, {p.city}, {p.state}
                  </span>
                </li>
              ))}
            </ul>
          </section>
          <CustomerEditForm
            customerId={customer.id}
            name={customer.name}
            email={customer.email}
            phones={customer.phones ?? []}
          />
          <AddPropertyForm customerId={customer.id} />
          <CustomerNoteForm customerId={customer.id} />
          <section style={{ marginTop: "var(--space-8)" }}>
            <h2 className="section-title">Timeline</h2>
            <TimelineList items={timeline} />
          </section>
        </>
      ) : (
        <p className="alert alert--error" style={{ marginTop: "var(--space-4)" }}>
          Customer not found.
        </p>
      )}
    </>
  );
}