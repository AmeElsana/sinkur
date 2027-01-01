import { and, eq, notExists } from "drizzle-orm";
import type { Db } from "@sinkur/db";
import { paymentAttempts, processorSandboxSettlements } from "@sinkur/db";

export type ProcessorSettlement = {
  processorReference: string;
  amountCents: number;
  status: string;
  invoiceId: string | null;
};

/** Lookup settlement in sandbox table or Stripe when configured. */
export async function lookupProcessorSettlement(
  db: Db,
  tenantId: string,
  processorReference: string,
): Promise<ProcessorSettlement | null> {
  const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (stripeKey) {
    try {
      const Stripe = (await import("stripe")).default;
      const stripe = new Stripe(stripeKey);
      const intent = await stripe.paymentIntents.retrieve(processorReference);
      if (intent.status === "succeeded" && intent.metadata?.tenantId === tenantId) {
        return {
          processorReference,
          amountCents: intent.amount_received ?? intent.amount,
          status: "succeeded",
          invoiceId: (intent.metadata?.invoiceId as string | undefined) ?? null,
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  const [row] = await db
    .select()
    .from(processorSandboxSettlements)
    .where(
      and(
        eq(processorSandboxSettlements.tenantId, tenantId),
        eq(processorSandboxSettlements.processorReference, processorReference),
      ),
    )
    .limit(1);

  if (!row) return null;
  return {
    processorReference: row.processorReference,
    amountCents: row.amountCents,
    status: row.status,
    invoiceId: row.invoiceId,
  };
}

/** Find an unmatched sandbox receipt, even if another receipt for this invoice was reconciled. */
export async function orphanSettlementForInvoice(
  db: Db,
  tenantId: string,
  invoiceId: string,
): Promise<ProcessorSettlement | null> {
  const [row] = await db
    .select()
    .from(processorSandboxSettlements)
    .where(
      and(
        eq(processorSandboxSettlements.tenantId, tenantId),
        eq(processorSandboxSettlements.invoiceId, invoiceId),
        eq(processorSandboxSettlements.status, "succeeded"),
        notExists(
          db.select({ id: paymentAttempts.id }).from(paymentAttempts).where(and(
            eq(paymentAttempts.tenantId, processorSandboxSettlements.tenantId),
            eq(paymentAttempts.processorReference, processorSandboxSettlements.processorReference),
            eq(paymentAttempts.invoiceId, processorSandboxSettlements.invoiceId),
            eq(paymentAttempts.status, "succeeded"),
          )),
        ),
      ),
    )
    .limit(1);

  if (!row) return null;

  return {
    processorReference: row.processorReference,
    amountCents: row.amountCents,
    status: row.status,
    invoiceId: row.invoiceId,
  };
}
