import { apiGet } from "@/lib/server-api";
import { PrintableDocument } from "@/components/printable-document";
import { PrintButton } from "./print-button";
export const dynamic = "force-dynamic";

type Preview = { invoice: { id: string; status: string; numberLabel: string; issuedAt: string | null; dueDate: string | null }; customer: { name: string; email: string | null }; lines: { description: string; amountCents: number }[]; template: { content: { title: string; intro: string; terms: string; footer: string; accent?: string } } };

export default async function InvoicePrint({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ templateId?: string }> }) {
  const { id } = await params;
  const { templateId } = await searchParams;
  const tenant = process.env.DEV_TENANT_ID;
  const [p, profile] = tenant ? await Promise.all([
    apiGet<Preview>(`/v1/tenants/${tenant}/invoices/${encodeURIComponent(id)}/preview${templateId ? `?templateId=${encodeURIComponent(templateId)}` : ""}`).catch(() => null),
    apiGet<{ profile: { businessName: string; phone: string | null; email: string | null } | null }>(`/v1/tenants/${tenant}/profile`).catch(() => ({ profile: null })),
  ]) : [null, { profile: null }];
  if (!p) return <p className="alert alert--error">Invoice not found.</p>;
  const directions = ["issued","partially_paid"].includes(p.invoice.status)
    ? await apiGet<{instructions:string}>(`/v1/tenants/${tenant}/receipts/instructions`).catch(()=>null) : null;
  return (
    <>
      <PrintButton backHref={`/invoices/${id}`} />
      <PrintableDocument business={{ name: profile.profile?.businessName ?? "Your business", phone: profile.profile?.phone, email: profile.profile?.email }} content={{...p.template.content, terms:[p.template.content.terms, directions?.instructions && `Payment instructions · ${directions.instructions} Include invoice ${p.invoice.numberLabel} as the reference.`].filter(Boolean).join("\n")}} numberLabel={p.invoice.numberLabel} date={p.invoice.issuedAt?.slice(0, 10) ?? null} dueDate={p.invoice.dueDate} customer={p.customer} lines={p.lines} draft={p.invoice.status === "draft"} />
    </>
  );
}
