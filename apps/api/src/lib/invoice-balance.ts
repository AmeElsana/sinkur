import { and, eq } from "drizzle-orm";
import type { Db } from "@sinkur/db";
import { invoiceLines, invoices, payments } from "@sinkur/db";
import { recordTimeline } from "./timeline.js";

export async function invoiceTotalCents(db: Db, tenantId: string, invoiceId: string) {
  const lines = await db
    .select({ amountCents: invoiceLines.amountCents })
    .from(invoiceLines)
    .where(and(eq(invoiceLines.tenantId, tenantId), eq(invoiceLines.invoiceId, invoiceId)));
  return lines.reduce((n, l) => n + l.amountCents, 0);
}

export async function invoicePaidCents(db: Db, tenantId: string, invoiceId: string) {
  const rows = await db
    .select({ amountCents: payments.amountCents })
    .from(payments)
    .where(
      and(
        eq(payments.tenantId, tenantId),
        eq(payments.invoiceId, invoiceId),
        eq(payments.status, "succeeded"),
      ),
    );
  const [invoice]=await db.select({openingPaidCents:invoices.openingPaidCents}).from(invoices).where(and(eq(invoices.tenantId,tenantId),eq(invoices.id,invoiceId)));
  return (invoice?.openingPaidCents??0)+rows.reduce((n, p) => n + p.amountCents, 0);
}

export async function refreshInvoicePaymentStatus(
  db: Db,
  tenantId: string,
  invoiceId: string,
  actorSubject: string,
) {
  const [invoice] = await db
    .select()
    .from(invoices)
    .where(and(eq(invoices.tenantId, tenantId), eq(invoices.id, invoiceId)))
    .limit(1);
  if (!invoice || invoice.status === "draft" || invoice.status === "void") return;

  const total = await invoiceTotalCents(db, tenantId, invoiceId);
  const paid = await invoicePaidCents(db, tenantId, invoiceId);

  let nextStatus = invoice.status;
  if (paid <= 0) {
    nextStatus = "issued";
  } else if (paid >= total && total > 0) {
    nextStatus = "paid";
  } else if (paid > 0) {
    nextStatus = "partially_paid";
  }

  if (nextStatus === invoice.status) return;

  await db.update(invoices).set({ status: nextStatus }).where(eq(invoices.id, invoiceId));

  await recordTimeline(db, {
    tenantId,
    aggregateType: invoice.jobId?"job":"customer",
    aggregateId: invoice.jobId??invoice.customerId,
    eventType: nextStatus === "paid" ? "invoice_paid" : nextStatus === "issued" ? "invoice_reopened" : "invoice_partially_paid",
    actorSubject,
    payload: { invoiceId, paidCents: paid, totalCents: total },
  });
}