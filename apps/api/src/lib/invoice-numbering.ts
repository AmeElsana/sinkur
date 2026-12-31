import { and, eq, sql } from "drizzle-orm";
import { invoiceNumbering, invoices, type Db } from "@sinkur/db";
import { formatInvoiceNumber } from "@sinkur/domain";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * Allocates the next invoice number inside the caller's transaction. The numbering row is locked, so concurrent
 * finalizations queue and each gets a distinct number; numbers already taken (manual or imported) are skipped; the
 * unique index on (tenant, number) is the final guard. Nothing else calls this: drafts, previews and downloads never
 * consume a number.
 */
export async function allocateInvoiceNumber(tx: Tx, tenantId: string): Promise<string> {
  await tx.insert(invoiceNumbering).values({ tenantId }).onConflictDoNothing();
  const [cfg] = await tx.select().from(invoiceNumbering).where(eq(invoiceNumbering.tenantId, tenantId)).for("update");
  let n = cfg!.nextNumber;
  for (let guard = 0; guard < 10_000; guard++, n++) {
    const candidate = formatInvoiceNumber(cfg!.prefix, n, cfg!.padding);
    const [taken] = await tx.select({ id: invoices.id }).from(invoices).where(and(eq(invoices.tenantId, tenantId), sql`lower(${invoices.number}) = lower(${candidate})`)).limit(1);
    if (taken) continue;
    await tx.update(invoiceNumbering).set({ nextNumber: n + 1, updatedAt: new Date() }).where(eq(invoiceNumbering.tenantId, tenantId));
    return candidate;
  }
  throw new Error("invoice_number_exhausted");
}

/** The number the next finalized invoice would get, for display only. It is not reserved. */
export async function peekInvoiceNumber(db: Db, tenantId: string): Promise<string> {
  const [cfg] = await db.select().from(invoiceNumbering).where(eq(invoiceNumbering.tenantId, tenantId));
  return formatInvoiceNumber(cfg?.prefix ?? "", cfg?.nextNumber ?? 1001, cfg?.padding ?? 0);
}

/** True when no invoice in the tenant already uses this number (case-insensitive). */
export async function invoiceNumberFree(db: Db | Tx, tenantId: string, value: string): Promise<boolean> {
  const [taken] = await (db as Db).select({ id: invoices.id }).from(invoices).where(and(eq(invoices.tenantId, tenantId), sql`lower(${invoices.number}) = lower(${value})`)).limit(1);
  return !taken;
}
