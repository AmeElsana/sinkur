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
              status: "draft",
            })
            .returning();

          await tx.insert(estimateVersions).values({
            tenantId,
            estimateId: estimate!.id,
            totalCents: body.totalCents ?? 0,
          });

          await recordTimeline(tx as unknown as Db, {
            tenantId,
            aggregateType: "customer",
            aggregateId: body.customerId,
            eventType: "estimate_drafted",
            actorSubject: auth.clerkUserId,
            payload: { estimateId: estimate!.id },
          });

          return {
            status: 201,
            body: {
              estimateId: estimate!.id,
              status: estimate!.status,
              jobId: null as string | null,
            },
          };
        });
      });
    },
  );

  app.post<{ Params: { tenantId: string; estimateId: string } }>(
    "/v1/tenants/:tenantId/estimates/:estimateId/send",
    async (request, reply) => {
      if (!requireDispatcher(request.auth)) {
        return reply.status(403).send({ error: "forbidden" });
      }
      const { tenantId, estimateId } = request.params;
      const auth = request.auth!;

      return withIdempotency(db, request, reply, tenantId, true, {}, async () => {
        const [estimate] = await db
          .select()
          .from(estimates)
          .where(and(eq(estimates.tenantId, tenantId), eq(estimates.id, estimateId)))
          .limit(1);
        if (!estimate) return { status: 404, body: { error: "not_found" } as object };
        if (estimate.status !== "draft") {
          return { status: 409, body: { error: "invalid_state" } as object };
        }

        const [updated] = await db
          .update(estimates)
          .set({ status: "sent", sentAt: new Date() })
          .where(and(eq(estimates.id, estimateId), eq(estimates.tenantId, tenantId)))
          .returning();

        await recordTimeline(db, {
          tenantId,
          aggregateType: "customer",
          aggregateId: estimate.customerId,
          eventType: "estimate_sent",
          actorSubject: auth.clerkUserId,
          payload: { estimateId },
        });

        return { status: 200, body: { estimateId, status: updated!.status } };
      });
    },
  );

  app.post<{ Params: { tenantId: string; estimateId: string } }>(
    "/v1/tenants/:tenantId/estimates/:estimateId/approve",
    async (request, reply) => {
      if (!requireDispatcher(request.auth)) {
        return reply.status(403).send({ error: "forbidden" });
      }
      const { tenantId, estimateId } = request.params;
      const auth = request.auth!;

      return withIdempotency(db, request, reply, tenantId, true, {}, async () => {
        const [estimate] = await db
          .select()
          .from(estimates)
          .where(and(eq(estimates.tenantId, tenantId), eq(estimates.id, estimateId)))
          .limit(1);
        if (!estimate) return { status: 404, body: { error: "not_found" } as object };
        if (estimate.status !== "sent") {
          return { status: 409, body: { error: "invalid_state" } as object };
        }
        if (estimate.linkedJobId) {
          return {
            status: 200,
            body: {
              estimateId,
              status: estimate.status,
              jobId: estimate.linkedJobId,
            },
          };
        }

        return await db.transaction(async (tx) => {
          const [job] = await tx
            .insert(jobs)
            .values({
              tenantId,
              customerId: estimate.customerId,
              propertyId: estimate.propertyId,
              type: "from_estimate",
              status: "unscheduled",
            })
            .returning();

          const [updated] = await tx
            .update(estimates)
            .set({ status: "approved", linkedJobId: job!.id })
            .where(and(eq(estimates.id, estimateId), eq(estimates.tenantId, tenantId)))
            .returning();

          await recordTimeline(tx as unknown as Db, {
            tenantId,
            aggregateType: "customer",
            aggregateId: estimate.customerId,
            eventType: "estimate_approved_job_opened",
            actorSubject: auth.clerkUserId,
            payload: { estimateId, jobId: job!.id },
          });

          return {
            status: 200,
            body: {
              estimateId,
              status: updated!.status,
              jobId: job!.id,
            },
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
      const [version] = await db
        .select()
        .from(estimateVersions)
        .where(
          and(eq(estimateVersions.tenantId, tenantId), eq(estimateVersions.estimateId, estimateId)),
        )
        .limit(1);
      return {
        ...estimate,
        totalCents: version?.totalCents ?? 0,
        jobId: estimate.linkedJobId,
      };
    },
  );
}