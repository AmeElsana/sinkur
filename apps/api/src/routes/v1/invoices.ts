import type { FastifyInstance } from "fastify";
import { and, eq } from "drizzle-orm";
import type { Db } from "@sinkur/db";
import { invoiceLines, invoices, jobScopeLines, jobs } from "@sinkur/db";
import { requireDispatcher } from "../../plugins/tenant-auth.js";
import { recordTimeline } from "../../lib/timeline.js";
import { withIdempotency } from "../../lib/idempotency.js";

interface DraftBody {
  jobId: string;
  lines?: { description: string; amountCents: number }[];
}

export async function registerInvoiceRoutes(app: FastifyInstance, db: Db) {
  app.post<{ Params: { tenantId: string }; Body: DraftBody }>(
    "/v1/tenants/:tenantId/invoices/draft",
    async (request, reply) => {
      if (!requireDispatcher(request.auth)) {
        return reply.status(403).send({ error: "forbidden" });
      }
      const { tenantId } = request.params;
      const auth = request.auth!;

      return withIdempotency(
        db,
        request,
        reply,
        tenantId,
        true,
        request.body,
        async () => {
          const { jobId, lines } = request.body ?? {};
          if (!jobId) return { status: 400, body: { error: "missing_job" } as object };

          const [job] = await db
            .select()
            .from(jobs)
            .where(and(eq(jobs.tenantId, tenantId), eq(jobs.id, jobId)))
            .limit(1);
          if (!job) return { status: 404, body: { error: "job_not_found" } as object };
          if (job.status !== "completed") {
            return { status: 409, body: { error: "job_not_completed" } as object };
          }

          const existingDraft = await db
            .select()
            .from(invoices)
            .where(
              and(
                eq(invoices.tenantId, tenantId),
                eq(invoices.jobId, jobId),
                eq(invoices.status, "draft"),
              ),
            )
            .limit(1);
          if (existingDraft.length > 0) {
            return { status: 409, body: { error: "draft_exists", invoiceId: existingDraft[0]!.id } };
          }

          return await db.transaction(async (tx) => {
            const performed = await tx
              .select()
              .from(jobScopeLines)
              .where(
                and(
                  eq(jobScopeLines.tenantId, tenantId),
                  eq(jobScopeLines.jobId, jobId),
                  eq(jobScopeLines.kind, "performed"),
                ),
              );

            const [invoice] = await tx
              .insert(invoices)
              .values({
                tenantId,
                jobId,
                customerId: job.customerId,
                status: "draft",
              })
              .returning();

            const draftLines =
              lines ??
              performed.map((p) => ({
                description: p.description,
                amountCents: 0,
              }));
            if (draftLines.length === 0) {
              draftLines.push({ description: "Service call — performed scope", amountCents: 0 });
            }

            await tx.insert(invoiceLines).values(
              draftLines.map((line) => ({
                tenantId,
                invoiceId: invoice!.id,
                description: line.description,
                amountCents: line.amountCents,
              })),
            );

            await recordTimeline(tx as unknown as Db, {
              tenantId,
              aggregateType: "job",
              aggregateId: jobId,
              eventType: "invoice_draft_created",
              actorSubject: auth.clerkUserId,
              payload: { invoiceId: invoice!.id },
            });

            return {
              status: 201,
              body: { id: invoice!.id, status: invoice!.status, jobId },
            };
          });
        },
      );
    },
  );

  app.post<{ Params: { tenantId: string; invoiceId: string } }>(
    "/v1/tenants/:tenantId/invoices/:invoiceId/issue",
    async (request, reply) => {
      if (!requireDispatcher(request.auth)) {
        return reply.status(403).send({ error: "forbidden" });
      }
      const { tenantId, invoiceId } = request.params;
      const auth = request.auth!;

      return withIdempotency(db, request, reply, tenantId, true, {}, async () => {
        const [invoice] = await db
          .select()
          .from(invoices)
          .where(and(eq(invoices.tenantId, tenantId), eq(invoices.id, invoiceId)))
          .limit(1);
        if (!invoice) return { status: 404, body: { error: "not_found" } as object };
        if (invoice.status !== "draft") {
          return { status: 409, body: { error: "not_draft" } as object };
        }

        const [updated] = await db
          .update(invoices)
          .set({ status: "issued", issuedAt: new Date() })
          .where(eq(invoices.id, invoiceId))
          .returning();

        await recordTimeline(db, {
          tenantId,
          aggregateType: "job",
          aggregateId: invoice.jobId,
          eventType: "invoice_issued",
          actorSubject: auth.clerkUserId,
          payload: { invoiceId },
        });

        return { status: 200, body: { id: updated!.id, status: updated!.status } };
      });
    },
  );

  app.get<{ Params: { tenantId: string; invoiceId: string } }>(
    "/v1/tenants/:tenantId/invoices/:invoiceId",
    async (request, reply) => {
      if (!requireDispatcher(request.auth)) {
        return reply.status(403).send({ error: "forbidden" });
      }
      const { tenantId, invoiceId } = request.params;
      const [invoice] = await db
        .select()
        .from(invoices)
        .where(and(eq(invoices.tenantId, tenantId), eq(invoices.id, invoiceId)))
        .limit(1);
      if (!invoice) return reply.status(404).send({ error: "not_found" });
      const lines = await db
        .select()
        .from(invoiceLines)
        .where(eq(invoiceLines.invoiceId, invoiceId));
      return { ...invoice, lines };
    },
  );
}