import type { FastifyInstance } from "fastify";
import { and, eq } from "drizzle-orm";
import type { Db } from "@sinkur/db";
import { estimateVersions, estimates, jobs } from "@sinkur/db";
import { requireDispatcher } from "../../plugins/tenant-auth.js";
import { recordTimeline } from "../../lib/timeline.js";
import { withIdempotency } from "../../lib/idempotency.js";

interface CreateEstimateBody {
  customerId: string;
  propertyId?: string;
  totalCents?: number;
}

export async function registerEstimateRoutes(app: FastifyInstance, db: Db) {
  app.post<{ Params: { tenantId: string }; Body: CreateEstimateBody }>(
    "/v1/tenants/:tenantId/estimates",
    async (request, reply) => {
      if (!requireDispatcher(request.auth)) {
        return reply.status(403).send({ error: "forbidden" });
      }
      const { tenantId } = request.params;
      const auth = request.auth!;

      return withIdempotency(db, request, reply, tenantId, true, request.body, async () => {
        const body = request.body;
        if (!body?.customerId) {
          return { status: 400, body: { error: "invalid_customer" } as object };
        }

        return await db.transaction(async (tx) => {
          const [estimate] = await tx
            .insert(estimates)
            .values({
              tenantId,
              customerId: body.customerId,
              propertyId: body.propertyId,
              status: "approved",
            })
            .returning();

          await tx.insert(estimateVersions).values({
            tenantId,
            estimateId: estimate!.id,
            totalCents: body.totalCents ?? 0,
          });

          const [job] = await tx
            .insert(jobs)
            .values({
              tenantId,
              customerId: body.customerId,
              propertyId: body.propertyId,
              type: "from_estimate",
              status: "unscheduled",
            })
            .returning();

          await recordTimeline(tx as unknown as Db, {
            tenantId,
            aggregateType: "customer",
            aggregateId: body.customerId,
            eventType: "estimate_approved_job_opened",
            actorSubject: auth.clerkUserId,
            payload: { estimateId: estimate!.id, jobId: job!.id },
          });

          return {
            status: 201,
            body: { estimateId: estimate!.id, jobId: job!.id, status: job!.status },
          };
        });
      });
    },
  );

  app.get<{ Params: { tenantId: string; estimateId: string } }>(
    "/v1/tenants/:tenantId/estimates/:estimateId",
    async (request, reply) => {
      if (!requireDispatcher(request.auth)) {
        return reply.status(403).send({ error: "forbidden" });
      }
      const { tenantId, estimateId } = request.params;
      const [estimate] = await db
        .select()
        .from(estimates)
        .where(and(eq(estimates.tenantId, tenantId), eq(estimates.id, estimateId)))
        .limit(1);
      if (!estimate) return reply.status(404).send({ error: "not_found" });
      const [job] = await db
        .select()
        .from(jobs)
        .where(
          and(eq(jobs.tenantId, tenantId), eq(jobs.customerId, estimate.customerId), eq(jobs.type, "from_estimate")),
        )
        .limit(1);
      return { ...estimate, jobId: job?.id ?? null };
    },
  );
}