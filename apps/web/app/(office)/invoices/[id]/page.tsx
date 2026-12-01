import Link from "next/link";
import { apiGet } from "@/lib/server-api";

const tenantId = process.env.DEV_TENANT_ID;

type Invoice = {
  id: string;
  status: string;
  jobId: string;
  lines: { description: string; amountCents: number }[];
};

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!tenantId) {
    return <main style={{ padding: "2rem" }}>Set DEV_TENANT_ID</main>;
  }

  let invoice: Invoice | null = null;
  try {
    invoice = await apiGet<Invoice>(`/v1/tenants/${tenantId}/invoices/${id}`);
  } catch {
    invoice = null;
  }

  return (
    <main style={{ padding: "2rem" }}>
      <Link href="/queue">← Queue</Link>
      {invoice ? (
        <>
          <h1 style={{ marginTop: "1rem" }}>Invoice {invoice.id.slice(0, 8)}</h1>
          <p>Status: {invoice.status}</p>
          <p>
            Job: <Link href={`/jobs/${invoice.jobId}`}>{invoice.jobId.slice(0, 8)}</Link>
          </p>
          <ul>
            {invoice.lines.map((line, i) => (
              <li key={i}>
                {line.description} — ${(line.amountCents / 100).toFixed(2)}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p>Invoice not found</p>
      )}
    </main>
  );
}