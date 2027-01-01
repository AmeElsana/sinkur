import type { FastifyInstance } from "fastify";
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@sinkur/db";
import { invoices, paymentAttempts, payments } from "@sinkur/db";
import { invoicePaidCents, invoiceTotalCents, refreshInvoicePaymentStatus } from "../../lib/invoice-balance.js";
import { recordTimeline } from "../../lib/timeline.js";

type StripeDevEvent = {
  type: string;
  data: { object: { id: string; currency?: string; amount: number; amount_received?: number; metadata?: Record<string, string> } };
};

export async function registerStripeWebhook(app: FastifyInstance, db: Db) {
  await app.register(async scope => {
    // Stripe signs the original bytes. Keep the raw parser confined to this endpoint.
    scope.addContentTypeParser("application/json", {parseAs:"buffer"}, (_req, body, done) => done(null, body));
    scope.post<{Body: Buffer}>("/webhooks/stripe", async (request, reply) => {
      const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();
      if (!stripeKey) {
        return reply.status(503).send({ error: "stripe_not_configured" });
      }

      const devMode = process.env.STRIPE_WEBHOOK_DEV === "1";
      const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
      let event: StripeDevEvent | null = null;

      if (devMode) {
        try {
          event = JSON.parse(request.body.toString("utf8")) as StripeDevEvent;
        } catch {
          return reply.code(400).send({error:"invalid_event"});
        }
      } else if (secret) {
        const sig = request.headers["stripe-signature"];
        if (!sig || typeof sig !== "string") {
          return reply.status(400).send({ error: "missing_signature" });
        }
        const Stripe = (await import("stripe")).default;
        const stripe = new Stripe(stripeKey);

        try {
          event = stripe.webhooks.constructEvent(request.body, sig, secret) as unknown as StripeDevEvent;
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
          const amountCents = intent.amount_received ?? intent.amount;
          if (!Number.isSafeInteger(amountCents) || amountCents <= 0 || !intent.id ||
              (!devMode && intent.currency !== "usd")) {
            return reply.code(400).send({error:"invalid_settlement"});
          }
          const accepted = await db.transaction(async tx => {
            await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${"stripe:"+intent.id},0))`);
            const [invoice] = await tx.select().from(invoices)
              .where(and(eq(invoices.tenantId, tenantId), eq(invoices.id, invoiceId))).for("update");
            if (!invoice || invoice.currency.toUpperCase() !== "USD") return false;
            const [existing] = await tx.select().from(paymentAttempts)
              .where(eq(paymentAttempts.processorReference, intent.id)).limit(1);
            if (existing) return existing.tenantId === tenantId && existing.invoiceId === invoiceId &&
              existing.amountCents === amountCents && existing.status === "succeeded";
            const connection = tx as unknown as Db;
            const balance = await invoiceTotalCents(connection,tenantId,invoiceId) -
              await invoicePaidCents(connection,tenantId,invoiceId);
            if (!["issued","partially_paid"].includes(invoice.status) || amountCents > balance) return false;
            const [payment] = await tx.insert(payments).values({
              tenantId, invoiceId, status:"succeeded", method:"card", amountCents,
            }).returning();
            await tx.insert(paymentAttempts).values({
              tenantId, paymentId:payment!.id, invoiceId, status:"succeeded", processorReference:intent.id, amountCents,
            });
            await refreshInvoicePaymentStatus(connection,tenantId,invoiceId,"stripe_webhook");
            await recordTimeline(tx,{
              tenantId, aggregateType:invoice.jobId?"job":"customer", aggregateId:invoice.jobId??invoice.customerId,
              eventType:"payment_recorded", actorSubject:"stripe_webhook",
              payload:{paymentId:payment!.id,processorReference:intent.id},
            });
            return true;
          });
          if (!accepted) return reply.code(409).send({error:"reconcile_required"});
        }
      }
      return reply.send({received:true});
    });
  });
}
