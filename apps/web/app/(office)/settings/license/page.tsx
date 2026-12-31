import { apiGet } from "@/lib/server-api";
import { PageHeader } from "@/components/page-header";
import { LicensePanel, type Status } from "./license-panel";
export const dynamic = "force-dynamic";

export default async function LicensePage({ searchParams }: { searchParams: Promise<{ signin?: string }> }) {
  const { signin } = await searchParams;
  const tenant = process.env.DEV_TENANT_ID;
  const status = tenant ? await apiGet<Status>(`/v1/tenants/${tenant}/license`, "admin").catch(() => null) : null;
  return (
    <>
      <PageHeader title="License" lead="Your license decides how many people can have accounts and which extras are on. It never locks your records: whatever happens to the license, you can open, change, print, export and back up everything." />
      {signin === "ok" && <p role="status" className="alert alert--muted">Signed in. Your license is active on this computer.</p>}
      {signin === "failed" && <p role="alert" className="alert alert--error">Sign-in did not finish. Try again, or paste a license key.</p>}
      {signin === "cancelled" && <p role="status" className="alert alert--muted">Sign-in was cancelled.</p>}
      {status ? <LicensePanel status={status} /> : <p className="alert alert--error">License information is unavailable right now. Sinkur keeps working.</p>}
    </>
  );
}
