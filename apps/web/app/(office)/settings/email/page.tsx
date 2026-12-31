import { apiGet } from "@/lib/server-api";
import { PageHeader } from "@/components/page-header";
import { EmailAccounts, type MailData } from "./accounts";
export const dynamic = "force-dynamic";
export default async function EmailSettingsPage({ searchParams }: { searchParams: Promise<{ connected?: string; error?: string }> }) {
  const tenant = process.env.DEV_TENANT_ID;
  const params = await searchParams;
  const data = tenant ? await apiGet<MailData>(`/v1/tenants/${tenant}/mail-accounts`).catch(() => null) : null;
  return (
    <>
      <PageHeader eyebrow="Settings" title="Email accounts" lead="Sinkur reads your business email on this computer to organize customers, work orders and invoices. It never sends, deletes or changes mail." />
      {params.connected && <p role="status" className="alert alert--muted" style={{ marginBottom: "var(--space-4)" }}>Connected {params.connected}. The first week of mail is importing now.</p>}
      {params.error && <p role="alert" className="alert alert--error" style={{ marginBottom: "var(--space-4)" }}>{params.error}</p>}
      {data ? <EmailAccounts data={data} /> : <p className="alert alert--error">Email settings could not load. Check that the local API is running.</p>}
    </>
  );
}
