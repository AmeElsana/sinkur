import type { FastifyInstance } from "fastify";
import { and, eq } from "drizzle-orm";
import type { Db } from "@sinkur/db";
import { invoices, paymentAttempts, payments } from "@sinkur/db";
import { refreshInvoicePaymentStatus } from "../../lib/invoice-balance.js";
import { recordTimeline } from "../../lib/timeline.js";

type StripeDevEvent = {
  type: string;
  data: { object: { id: string; amount: number; amount_received?: number; metadata?: Record<string, string> } };
};

export async function registerStripeWebhook(app: FastifyInstance, db: Db) {
  app.post("/webhooks/stripe", async (request, reply) => {
    const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();
    if (!stripeKey) {
      return reply.status(503).send({ error: "stripe_not_configured" });
    }

    const devMode = process.env.STRIPE_WEBHOOK_DEV === "1";
    const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
    let event: StripeDevEvent | null = null;

    if (devMode) {
      event = request.body as StripeDevEvent;
    } else if (secret) {
      const sig = request.headers["stripe-signature"];
      if (!sig || typeof sig !== "string") {
        return reply.status(400).send({ error: "missing_signature" });
      }
      const Stripe = (await import("stripe")).default;
      const stripe = new Stripe(stripeKey);
      const raw = JSON.stringify(request.body);
      try {
        event = stripe.webhooks.constructEvent(raw, sig, secret) as unknown as StripeDevEvent;
      } catch {
        return reply.status(400).send({ error: "invalid_signature" });
      }
    } else {
      return reply.status(503).send({ error: "webhook_not_configured" });
    }

    if (event?.type === "payment_intent.succeeded") {
      const intent = event.data.object;
      const tenantId = intent.metadata?.tenantId;
      const invoiceId = intent.metadata?.invoiceId;
      if (tenantId && invoiceId) {
        const [existing] = await db
          .select()
          .from(paymentAttempts)
          .where(
            and(
              eq(paymentAttempts.tenantId, tenantId),
              eq(paymentAttempts.processorReference, intent.id),
            ),
          )
          .limit(1);

        if (!existing) {
          await db.transaction(async (tx) => {
            const amountCents = intent.amount_received ?? intent.amount;
            const [payment] = await tx
              .insert(payments)
              .values({
                tenantId,
                invoiceId,
                status: "succeeded",
                method: "card",
                amountCents,
              })
              .returning();

            await tx.insert(paymentAttempts).values({
              tenantId,
              paymentId: payment!.id,
              invoiceId,
              status: "succeeded",
              processorReference: intent.id,
              amountCents,
            });

            const [invoice] = await tx
              .select()
              .from(invoices)
              .where(and(eq(invoices.tenantId, tenantId), eq(invoices.id, invoiceId)))
              .limit(1);

            await refreshInvoicePaymentStatus(tx as unknown as Db, tenantId, invoiceId, "stripe_webhook");
            if (invoice) {
              await recordTimeline(tx as unknown as Db, {
                tenantId,
                aggregateType: invoice.jobId?"job":"customer",
                aggregateId: invoice.jobId??invoice.customerId,
                eventType: "payment_recorded",
                actorSubject: "stripe_webhook",
                payload: { paymentId: payment!.id, processorReference: intent.id },
              });
            }
          });
        }
      }
    }

    return reply.send({ received: true });
  });
}