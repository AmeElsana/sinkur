import { apiGet } from "@/lib/server-api";
import { PageHeader } from "@/components/page-header";
import { BillingSettings, type Template } from "./billing-settings";
export const dynamic = "force-dynamic";
export default async function BillingSettingsPage() {
  const tenant = process.env.DEV_TENANT_ID;
  const [numbering, policy, templates] = tenant ? await Promise.all([
    apiGet<{ prefix: string; nextNumber: number; padding: number; nextPreview: string }>(`/v1/tenants/${tenant}/invoice-numbering`).catch(() => null),
    apiGet<{ thresholdCents: number | null; mode: "off" | "warn" | "require" }>(`/v1/tenants/${tenant}/proposal-policy`).catch(() => null),
    apiGet<{ items: Template[]; defaults: Record<string, Template["content"]> }>(`/v1/tenants/${tenant}/templates`).catch(() => null),
  ]) : [null, null, null];
  return (
    <>
      <PageHeader title="Invoices and proposals" lead="Numbering, when a proposal is required, and the documents you print or save as PDF. Sinkur never sends invoices or proposals on its own." />
      {numbering && policy && templates ? <BillingSettings numbering={numbering} policy={policy} templates={templates.items} defaults={templates.defaults} /> : <p className="alert alert--error">Billing settings are unavailable right now.</p>}
    </>
  );
}
