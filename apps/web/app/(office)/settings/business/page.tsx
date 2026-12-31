import { apiGet } from "@/lib/server-api";
import { PageHeader } from "@/components/page-header";
import { BusinessProfileForm, type ProfileResponse } from "@/components/business-profile-form";
export const dynamic = "force-dynamic";
export default async function BusinessSettingsPage() {
  const tenant = process.env.DEV_TENANT_ID;
  const data = tenant ? await apiGet<ProfileResponse>(`/v1/tenants/${tenant}/profile`).catch(() => null) : null;
  return (
    <>
      <PageHeader eyebrow="Settings" title="Business profile" lead="Your business details stay on this computer. Trades guide how Sinkur recognizes work in your email." />
      {data ? <section className="panel"><BusinessProfileForm data={data} mode="settings" /></section> : <p className="alert alert--error">The business profile could not load. Check that the local API is running.</p>}
    </>
  );
}
