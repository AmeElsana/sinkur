import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { apiGet } from "@/lib/server-api";
import { Receipts, type Workspace } from "./receipts";

export default async function ReceiptPage({searchParams}:{searchParams:Promise<{invoice?:string}>}) {
  const {invoice}=await searchParams;
  const data = await apiGet<Workspace>(`/v1/tenants/${process.env.DEV_TENANT_ID}/receipts`).catch(() => null);
  return <>
    <Link className="back-link" href="/invoices">← Invoices</Link>
    <PageHeader title="Payments & reconciliation" />
    {data ? <Receipts data={data} initialInvoice={invoice}/> : <p role="alert">Receipts unavailable. Check your billing access and API connection.</p>}
  </>;
}
