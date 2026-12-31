import Link from "next/link";
import { apiGet } from "@/lib/server-api";
import { PageHeader } from "@/components/page-header";
import { RecordReview, type RecordDetail } from "./record-review";
export const dynamic = "force-dynamic";
export default async function RecordPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const tenant = process.env.DEV_TENANT_ID;
  const [detail, customers] = tenant ? await Promise.all([
    apiGet<RecordDetail>(`/v1/tenants/${tenant}/records/${encodeURIComponent(id)}`).catch(() => null),
    apiGet<{ items: { id: string; name: string; email: string | null }[] }>(`/v1/tenants/${tenant}/customers?limit=100`).catch(() => ({ items: [] })),
  ]) : [null, { items: [] }];
  if (!detail) return <><PageHeader title="Record not found" /><p><Link href="/review">Back to Needs review</Link></p></>;
  return <RecordReview detail={detail} customers={customers.items} />;
}
