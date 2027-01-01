import type { FastifyInstance } from "fastify";
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@sinkur/db";
import {
  invoiceLines,
  invoices,
  jobAssignments,
  paymentAttempts,
  payments,
  processorSandboxSettlements,
} from "@sinkur/db";
import {
  requireAdmin,
  requireCollector,
  requireDispatcher,
} from "../../plugins/tenant-auth.js";
import type { RequestAuth } from "../../types/auth.js";
import { withIdempotency } from "../../lib/idempotency.js";
import { recordTimeline } from "../../lib/timeline.js";
import { lookupProcessorSettlement, orphanSettlementForInvoice } from "../../lib/processor-lookup.js";
import {
  invoicePaidCents,
  invoiceTotalCents,
  refreshInvoicePaymentStatus,
} from "../../lib/invoice-balance.js";

import { referenceUsed, registerReceipts } from "./receipts.js";

interface CollectBody {
  invoiceId: string;
  method: "cash" | "card";
  amountCents?: number;
  receiptReference?: string;
  processorReference?: string;
}

interface ReconcileBody {
  processorReference: string;
  invoiceId: string;
}

async function technicianAssignedToJob(
  db: Db,
  tenantId: string,
  jobId: string,
  clerkUserId: string,
) {
  const [assignment] = await db
    .select()
    .from(jobAssignments)
    .where(
      and(
        eq(jobAssignments.tenantId, tenantId),
        eq(jobAssignments.jobId, jobId),
        eq(jobAssignments.technicianClerkUserId, clerkUserId),
        eq(jobAssignments.active, true),
      ),
    )
    .limit(1);
  return Boolean(assignment);
}

async function canCollectOnInvoice(
  db: Db,
  auth: RequestAuth,
  tenantId: string,
  invoice: { jobId: string | null },
  method: "cash" | "card",
) {
  // Signed-in accounts: billing.finalize records any payment; field.access lets a technician collect cash on an assigned job.
  if (auth.permissions) {
    if (auth.permissions.includes("billing.finalize")) return true;
    if (method === "card" || !auth.permissions.includes("field.access") || !invoice.jobId) return false;
    return technicianAssignedToJob(db, tenantId, invoice.jobId, auth.clerkUserId);
  }
  if (method === "card") return requireDispatcher(auth);
  if (requireDispatcher(auth)) return true;
  if (auth.role !== "technician" || !invoice.jobId) return false;
  return technicianAssignedToJob(db, tenantId, invoice.jobId, auth.clerkUserId);
}

async function invoiceBalanceCents(db: Db, tenantId: string, invoiceId: string) {
  const lines = await db
    .select({ amountCents: invoiceLines.amountCents })
    .from(invoiceLines)
    .where(and(eq(invoiceLines.tenantId, tenantId), eq(invoiceLines.invoiceId, invoiceId)));
  return Math.max(0, lines.reduce((n, l) => n + l.amountCents, 0)-await invoicePaidCents(db,tenantId,invoiceId));
}

export async function registerPaymentRoutes(app: FastifyInstance, db: Db) {
  registerReceipts(app, db);
  app.get<{ Params: { tenantId: string; invoiceId: string } }>(
    "/v1/tenants/:tenantId/invoices/:invoiceId/payments",
    async (request, reply) => {
      const auth = request.auth;
      if (!auth) return reply.status(403).send({ error: "forbidden" });
      const { tenantId, invoiceId } = request.params;
      const [invoice] = await db
        .select()
        .from(invoices)
        .where(and(eq(invoices.tenantId, tenantId), eq(invoices.id, invoiceId)))
        .limit(1);
      if (!invoice) return reply.status(404).send({ error: "not_found" });
      if (!(await canCollectOnInvoice(db, auth, tenantId, invoice, "cash"))) {
        return reply.status(403).send({ error: "forbidden" });
      }
      const rows = await db
        .select()
        .from(payments)
        .where(and(eq(payments.tenantId, tenantId), eq(payments.invoiceId, invoiceId)));
      const totalCents = await invoiceTotalCents(db, tenantId, invoiceId);
      const paidCents = await invoicePaidCents(db, tenantId, invoiceId);
      return {
        items: rows,
        totalCents,
        paidCents,
        balanceDueCents: invoice.status==="void"?0:Math.max(0, totalCents - paidCents),
        openingPaidCents:invoice.openingPaidCents,
      };
    },
  );

  app.post<{ Params: { tenantId: string }; Body: CollectBody }>(
    "/v1/tenants/:tenantId/payments",
    async (request, reply) => {
      const auth = request.auth;
      if (!auth || !requireCollector(auth)) {
        return reply.status(403).send({ error: "forbidden" });
      }
      const { tenantId } = request.params;

      return withIdempotency(db, request, reply, tenantId, true, request.body, async () => {
        const body = request.body;
        if (!body?.invoiceId || !["cash","card"].includes(body.method)) {
          return { status: 400, body: { error: "invalid_body" } as object };
        }

        const [invoice] = await db
          .select()
          .from(invoices)
          .where(and(eq(invoices.tenantId, tenantId), eq(invoices.id, body.invoiceId)))
          .limit(1);
        if (!invoice) return { status: 404, body: { error: "invoice_not_found" } as object };

        if (!(await canCollectOnInvoice(db, auth, tenantId, invoice, body.method))) {
          return { status: 403, body: { error: "forbidden" } as object };
        }

        if (body.method === "cash") {
          const receipt = body.receiptReference?.trim();
          if (!receipt) {
            return { status: 400, body: { error: "missing_receipt_reference" } as object };
          }
          const dupEarly = await db
            .select()
            .from(paymentAttempts)
            .where(
              and(
                eq(paymentAttempts.tenantId, tenantId),
                eq(paymentAttempts.receiptReference, receipt),
              ),
            )
            .limit(1);
          if (dupEarly.length > 0) {
            return { status: 409, body: { error: "duplicate_receipt" } as object };
          }
        }

        if (invoice.status !== "issued" && invoice.status !== "partially_paid") {
          return { status: 409, body: { error: "invoice_not_collectible" } as object };
        }

        const orphan = await orphanSettlementForInvoice(db, tenantId, body.invoiceId);
        if (orphan) {
          return {
            status: 409,
            body: {
              error: "reconcile_required",
              message: "Orphan processor settlement exists; call reconcile before new collection",
              processorReference: orphan.processorReference,
            } as object,
          };
        }

        const due=await invoiceBalanceCents(db,tenantId,body.invoiceId);
        if(body.amountCents!==undefined&&(!Number.isInteger(body.amountCents)||body.amountCents<=0||body.amountCents>due)||due<=0)return {status:409,body:{error:"invalid_collection_amount",message:"Payment must be positive and not exceed current balance."}};
        if (body.method === "card") {
          const stripeKey = process.env.STRIPE_SECRET_KEY?.trim();
          if (!stripeKey) {
            return {
              status: 501,
              body: { error: "stripe_not_configured" } as object,
            };
          }
          const Stripe = (await import("stripe")).default;
          const stripe = new Stripe(stripeKey);
          const balance = body.amountCents ?? (await invoiceBalanceCents(db, tenantId, body.invoiceId));
          const intent = await stripe.paymentIntents.create({
            amount: balance,
            currency: "usd",
            metadata: { tenantId, invoiceId: body.invoiceId },
          });
          return {
            status: 201,
            body: {
              processorReference: intent.id,
              clientSecret: intent.client_secret,
              status: intent.status,
            },
          };
        }

        const receipt = body.receiptReference!.trim();

        return await db.transaction(async (tx) => {
          if (await referenceUsed(tx,tenantId,receipt)) return {status:409,body:{error:"duplicate_receipt"} as object};
          await tx.execute(sql`select id from invoices where tenant_id=${tenantId} and id=${body.invoiceId} for update`);
          const [current]=await tx.select({status:invoices.status}).from(invoices).where(and(eq(invoices.tenantId,tenantId),eq(invoices.id,body.invoiceId)));
          const remaining=await invoiceBalanceCents(tx as unknown as Db,tenantId,body.invoiceId);
          const amountCents=body.amountCents??remaining;
          if(!current||!["issued","partially_paid"].includes(current.status)||!Number.isInteger(amountCents)||amountCents<=0||amountCents>remaining)return {status:409,body:{error:"invalid_collection_amount",message:"Payment exceeds current collectible balance."}};
          const [payment] = await tx
            .insert(payments)
            .values({
              tenantId,
              invoiceId: body.invoiceId,
              status: "succeeded",
              method: "cash",
              amountCents,
            })
            .returning();

          await tx.insert(paymentAttempts).values({
            tenantId,
            paymentId: payment!.id,
            invoiceId: body.invoiceId,
            status: "succeeded",
            receiptReference: receipt,
            amountCents,
          });

          await recordTimeline(tx as unknown as Db, {
            tenantId,
            aggregateType: invoice.jobId?"job":"customer",
            aggregateId: invoice.jobId??invoice.customerId,
            eventType: "payment_recorded",
            actorSubject: auth.clerkUserId,
            payload: { paymentId: payment!.id, method: "cash", amountCents },
          });

          await refreshInvoicePaymentStatus(tx as unknown as Db, tenantId, body.invoiceId, auth.clerkUserId);

          return {
            status: 201,
            body: { paymentId: payment!.id, status: "succeeded", amountCents },
          };
        });
      });
    },
  );

  app.post<{ Params: { tenantId: string }; Body: ReconcileBody }>(
    "/v1/tenants/:tenantId/payments/reconcile",
    async (request, reply) => {
      if (!requireAdmin(request.auth)) {
        return reply.status(403).send({ error: "forbidden" });
      }
      const { tenantId } = request.params;
      const auth = request.auth!;
      const processorReference = request.body?.processorReference?.trim();
      const invoiceId = request.body?.invoiceId;
      if (!processorReference || !invoiceId) {
        return reply.status(400).send({ error: "invalid_body" });
      }

      const settlement = await lookupProcessorSettlement(db, tenantId, processorReference);
      if (!settlement || settlement.status !== "succeeded") {
        return reply.status(404).send({ error: "settlement_not_found" });
      }
      if (settlement.invoiceId !== invoiceId) {
        return reply.status(409).send({ error: "settlement_invoice_mismatch" });
      }

      const [existing] = await db
        .select()
        .from(paymentAttempts)
        .where(
          and(
            eq(paymentAttempts.tenantId, tenantId),
            eq(paymentAttempts.processorReference, processorReference),
          ),
        )
        .limit(1);

      if (existing) {
        return reply.status(409).send({
          error: "already_reconciled",
          attemptId: existing.id,
        });
      }

      const [invoice] = await db
        .select()
        .from(invoices)
        .where(and(eq(invoices.tenantId, tenantId), eq(invoices.id, invoiceId)))
        .limit(1);
      if (!invoice) return reply.status(404).send({ error: "invoice_not_found" });

      const result = await db.transaction(async (tx) => {
        const [payment] = await tx
          .insert(payments)
          .values({
            tenantId,
            invoiceId,
            status: "succeeded",
            method: "card",
            amountCents: settlement.amountCents,
          })
          .returning();

        const [attempt] = await tx
          .insert(paymentAttempts)
          .values({
            tenantId,
            paymentId: payment!.id,
            invoiceId,
            status: "succeeded",
            processorReference,
            amountCents: settlement.amountCents,
          })
          .returning();

        await recordTimeline(tx as unknown as Db, {
          tenantId,
          aggregateType: invoice.jobId?"job":"customer",
          aggregateId: invoice.jobId??invoice.customerId,
          eventType: "payment_reconciled",
          actorSubject: auth.clerkUserId,
          payload: { paymentId: payment!.id, processorReference },
        });

        await refreshInvoicePaymentStatus(tx as unknown as Db, tenantId, invoiceId, auth.clerkUserId);
        return { paymentId: payment!.id, attemptId: attempt!.id };
      });

      return reply.send({ ...result, status: "reconciled" });
    },
  );

  /** Test-only: seed a processor settlement without a local attempt (sandbox). */
  app.post<{
    Params: { tenantId: string };
    Body: { processorReference: string; invoiceId: string; amountCents: number };
  }>("/v1/tenants/:tenantId/payments/sandbox/settlements", async (request, reply) => {
    if (process.env.ALLOW_PAYMENT_SANDBOX_SEED !== "1") {
      return reply.status(404).send({ error: "not_found" });
    }
    if (!requireAdmin(request.auth)) {
      return reply.status(403).send({ error: "forbidden" });
    }
    const { tenantId } = request.params;
    const { processorReference, invoiceId, amountCents } = request.body ?? {};
    if (!processorReference || !invoiceId || amountCents == null) {
      return reply.status(400).send({ error: "invalid_body" });
    }
    await db
      .insert(processorSandboxSettlements)
      .values({ tenantId, processorReference, invoiceId, amountCents, status: "succeeded" })
      .onConflictDoUpdate({
        target: [
          processorSandboxSettlements.tenantId,
          processorSandboxSettlements.processorReference,
        ],
        set: { invoiceId, amountCents, status: "succeeded" },
      });
    return reply.status(201).send({ processorReference, invoiceId, amountCents });
  });
}
