import type { FastifyInstance } from "fastify";
import { allocateInvoiceNumber } from "../../lib/invoice-numbering.js";
import { proposalCheckForJob } from "../../lib/proposal-policy.js";
import { and, desc, eq, ilike, lt, or } from "drizzle-orm";
import type { Db } from "@sinkur/db";
import { invoiceLines, invoices, jobAssignments, jobScopeLines, jobs } from "@sinkur/db";
import { requireDispatcher, requirePermission } from "../../plugins/tenant-auth.js";
const canFinalize = (a: Parameters<typeof requirePermission>[0]) => requirePermission(a, "billing.finalize", requireDispatcher);
import type { RequestAuth } from "../../types/auth.js";
import { recordTimeline } from "../../lib/timeline.js";
import { withIdempotency } from "../../lib/idempotency.js";
import { encodeTimeIdCursor, parseLimit, parseTimeIdCursor } from "../../lib/pagination.js";

interface DraftBody {
  jobId: string;
  lines?: { description: string; amountCents: number }[];
}

async function authorizeJobInvoiceRead(
  db: Db,
  auth: RequestAuth,
  tenantId: string,
  jobId: string | null,
) {
  if (requireDispatcher(auth)) return true;
  if (auth.role !== "technician" || !jobId) return false;
  const [assignment] = await db
    .select()
    .from(jobAssignments)
    .where(
      and(
        eq(jobAssignments.tenantId, tenantId),
        eq(jobAssignments.jobId, jobId),
        eq(jobAssignments.technicianClerkUserId, auth.clerkUserId),
        eq(jobAssignments.active, true),
      ),
    )
    .limit(1);
  return Boolean(assignment);
}

export async function registerInvoiceRoutes(app: FastifyInstance, db: Db) {
  app.get<{
    Params: { tenantId: string };
    Querystring: { status?: string; cursor?: string; limit?: string; q?: string };
  }>("/v1/tenants/:tenantId/invoices", async (request, reply) => {
    if (!requireDispatcher(request.auth)) {
      return reply.status(403).send({ error: "forbidden" });
    }
    const { tenantId } = request.params;
    const limit = parseLimit(request.query.limit);
    const statusFilter = request.query.status?.trim();
    const cursor = parseTimeIdCursor(request.query.cursor);

    const conditions = [eq(invoices.tenantId, tenantId)];
    if (statusFilter) conditions.push(eq(invoices.status, statusFilter));
    const q = request.query.q?.trim();
    if (q) {
      if (q.length > 80) return reply.status(400).send({ error: "invalid_query" });
      // Reference search; LIKE wildcards in the query are matched literally.
      conditions.push(ilike(invoices.legacyInvoiceRef, `%${q.replace(/[\\%_]/g, (c) => "\\" + c)}%`));
    }
    if (cursor) {
      conditions.push(
        or(
          lt(invoices.createdAt, cursor.at),
          and(eq(invoices.createdAt, cursor.at), lt(invoices.id, cursor.id)),
        )!,
      );
    }

    const rows = await db
      .select({
        id: invoices.id,
        status: invoices.status,
        jobId: invoices.jobId,
        customerId: invoices.customerId,
        createdAt: invoices.createdAt,
        legacyInvoiceRef: invoices.legacyInvoiceRef,
        currency: invoices.currency,
      })
      .from(invoices)
      .where(and(...conditions))
      .orderBy(desc(invoices.createdAt), desc(invoices.id))
      .limit(limit + 1);

    const page = rows.slice(0, limit);
    const nextCursor =
      rows.length > limit
        ? encodeTimeIdCursor(page[page.length - 1]!.createdAt, page[page.length - 1]!.id)
        : null;

    return {
      items: page.map((r) => ({
        id: r.id,
        status: r.status,
        jobId: r.jobId,
        customerId: r.customerId,
        createdAt: r.createdAt.toISOString(),
        legacyInvoiceRef:r.legacyInvoiceRef,currency:r.currency,
      })),
      nextCursor,
    };
  });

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
          if(job.legacyHistorical)return {status:409,body:{error:"historical_job",message:"Import the existing invoice rather than creating a new bill for historical work."}};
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
      if (!canFinalize(request.auth)) {
        return reply.status(403).send({ error: "forbidden" });
      }
      const { tenantId, invoiceId } = request.params;
      const auth = request.auth!;

      return withIdempotency(db, request, reply, tenantId, true, {}, async () => {
        // Finalizing is the only step that assigns an invoice number, in the same transaction as the status change.
        const result = await db.transaction(async (tx) => {
          const [invoice] = await tx
            .select()
            .from(invoices)
            .where(and(eq(invoices.tenantId, tenantId), eq(invoices.id, invoiceId)))
            .for("update");
          if (!invoice) return { status: 404, body: { error: "not_found" } as object };
          if (invoice.status !== "draft") {
            return { status: 409, body: { error: "not_draft" } as object };
          }
          const check = invoice.jobId ? await proposalCheckForJob(tx as unknown as Db, tenantId, invoice.jobId) : null;
          if (check?.blocked) return { status: 409, body: { error: "proposal_required", message: check.message } as object };
          const number = invoice.number ?? (await allocateInvoiceNumber(tx, tenantId));
          const [updated] = await tx
            .update(invoices)
            .set({ status: "issued", issuedAt: new Date(), number, numberSource: invoice.numberSource ?? "sequence" })
            .where(eq(invoices.id, invoiceId))
            .returning();
          await recordTimeline(tx as unknown as Db, {
            tenantId,
            aggregateType: invoice.jobId?"job":"customer",
            aggregateId: invoice.jobId??invoice.customerId,
            eventType: "invoice_issued",
            actorSubject: auth.clerkUserId,
            payload: { invoiceId, number },
          });
          return { status: 200, body: { id: updated!.id, status: updated!.status, number, ...(check?.message ? { warning: check.message } : {}) } };
        });
        return result;
      });
    },
  );

  app.get<{ Params: { tenantId: string; jobId: string } }>(
    "/v1/tenants/:tenantId/jobs/:jobId/invoices",
    async (request, reply) => {
      const auth = request.auth;
      if (!auth) return reply.status(403).send({ error: "forbidden" });
      const { tenantId, jobId } = request.params;
      if (!(await authorizeJobInvoiceRead(db, auth, tenantId, jobId))) {
        return reply.status(403).send({ error: "forbidden" });
      }
      const rows = await db
        .select({
          id: invoices.id,
          status: invoices.status,
          jobId: invoices.jobId,
        })
        .from(invoices)
        .where(and(eq(invoices.tenantId, tenantId), eq(invoices.jobId, jobId)));
      return { items: rows };
    },
  );

  app.get<{ Params: { tenantId: string; invoiceId: string } }>(
    "/v1/tenants/:tenantId/invoices/:invoiceId",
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
      if (!(await authorizeJobInvoiceRead(db, auth, tenantId, invoice.jobId))) {
        return reply.status(403).send({ error: "forbidden" });
      }
      const lines = await db
        .select()
        .from(invoiceLines)
        .where(eq(invoiceLines.invoiceId, invoiceId));
      return { ...invoice, lines };
    },
  );
}