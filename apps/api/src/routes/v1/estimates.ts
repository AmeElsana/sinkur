import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { and, desc, eq, sql } from "drizzle-orm";
import type { Db } from "@sinkur/db";
import { customers, properties, estimateVersions, estimates, jobs } from "@sinkur/db";
import { requireDispatcher } from "../../plugins/tenant-auth.js";
import { recordTimeline } from "../../lib/timeline.js";
import { withIdempotency } from "../../lib/idempotency.js";

import { registerDigital } from "./digital-estimates.js";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

function estimateMutation(db: Db, request: FastifyRequest, reply: FastifyReply,
  tenantId: string, input: unknown, run: (tx: Tx) => Promise<{status:number;body:object}>) {
  return db.transaction(async tx => {
    const key = request.headers["idempotency-key"];
    if (key) await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${tenantId + ":" + key}, 0))`);
    return withIdempotency(tx, request, reply, tenantId, true, input, () => run(tx));
  });
}

interface CreateEstimateBody {
  customerId: string;
  propertyId?: string;
  totalCents?: number;
}

export async function registerEstimateRoutes(app: FastifyInstance, db: Db) {
  registerDigital(app,db);
  app.post<{ Params: { tenantId: string }; Body: CreateEstimateBody }>(
    "/v1/tenants/:tenantId/estimates",
    async (request, reply) => {
      if (!requireDispatcher(request.auth)) {
        return reply.status(403).send({ error: "forbidden" });
      }
      const { tenantId } = request.params;
      const auth = request.auth!;

      return estimateMutation(db, request, reply, tenantId, request.body, async tx => {
        const body = request.body;
        const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
        if (!body?.customerId || !uuid.test(body.customerId) || (body.propertyId != null && !uuid.test(body.propertyId))) {
          return { status: 400, body: { error: "invalid_customer" } as object };
        }

          const [owner] = await tx.select({ id: customers.id }).from(customers)
            .where(and(eq(customers.tenantId, tenantId), eq(customers.id, body.customerId)));
          if (!owner) return { status: 400, body: { error: "invalid_customer" } as object };
          if (body.propertyId) {
            const [site] = await tx.select({ id: properties.id }).from(properties)
              .where(and(eq(properties.id, body.propertyId), eq(properties.tenantId, tenantId), eq(properties.customerId, owner.id)));
            if (!site) return { status: 400, body: { error: "invalid_property" } as object };
          }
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

          await recordTimeline(tx, {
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

      return estimateMutation(db, request, reply, tenantId, { estimateId, route: request.routeOptions.url }, async tx => {
          const [estimate] = await tx
            .select()
            .from(estimates)
            .where(and(eq(estimates.tenantId, tenantId), eq(estimates.id, estimateId)))
            .limit(1).for("update");
          if (!estimate) return { status: 404, body: { error: "not_found" } as object };
          const [digital] = await tx.execute(sql`select 1 from digital_terms where tenant_id=${tenantId} and estimate_id=${estimateId} limit 1`);
          if (digital) return {status:409, body:{error:"digital_estimate"} as object};
          if (estimate.status !== "draft") {
            return { status: 409, body: { error: "invalid_state" } as object };
          }

          const [updated] = await tx
            .update(estimates)
            .set({ status: "sent", sentAt: new Date() })
            .where(and(eq(estimates.id, estimateId), eq(estimates.tenantId, tenantId)))
            .returning();

          await recordTimeline(tx, {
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

      return estimateMutation(db, request, reply, tenantId, { estimateId, route: request.routeOptions.url }, async tx => {
          const [estimate] = await tx.select().from(estimates)
            .where(and(eq(estimates.tenantId, tenantId), eq(estimates.id, estimateId)))
            .limit(1).for("update");
          if (!estimate) return { status: 404, body: { error: "not_found" } as object };
          const [digital] = await tx.execute(sql`select 1 from digital_terms where tenant_id=${tenantId} and estimate_id=${estimateId} limit 1`);
          if (digital) return {status:409, body:{error:"digital_estimate"} as object};
          if (estimate.status === "approved" && estimate.linkedJobId) {
            return { status: 200, body: { estimateId, status: estimate.status, jobId: estimate.linkedJobId } };
          }
          if (estimate.status !== "sent" || estimate.linkedJobId) {
            return { status: 409, body: { error: "invalid_state" } as object };
          }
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

          await recordTimeline(tx, {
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
        .orderBy(desc(estimateVersions.version))
        .limit(1);
      return {
        ...estimate,
        totalCents: version?.totalCents ?? 0,
        jobId: estimate.linkedJobId,
      };
    },
  );
}
