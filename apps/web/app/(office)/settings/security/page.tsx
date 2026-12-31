import { apiGet } from "@/lib/server-api";
import { PageHeader } from "@/components/page-header";
import { SecurityPanel } from "./security-panel";
export const dynamic = "force-dynamic";

export default async function SecurityPage() {
  const tenant = process.env.DEV_TENANT_ID;
  const [security, backups] = tenant ? await Promise.all([
    apiGet<{ lanEnabled: boolean; authMode: "dev" | "local"; backupDir: string }>(`/v1/tenants/${tenant}/security`, "admin").catch(() => null),
    apiGet<{ directory: string; files: { fileName: string; bytes: number; createdAt: string }[]; runs: { id: string; kind: string; fileName: string; status: string; error: string | null; createdAt: string }[] }>(`/v1/tenants/${tenant}/backups`, "admin").catch(() => null),
  ]) : [null, null];
  return (
    <>
      <PageHeader title="Security and backups" lead="Sinkur keeps your data on this computer. Back it up regularly and keep a copy somewhere else, such as a USB drive." />
      <SecurityPanel security={security} backups={backups} />
    </>
  );
}
