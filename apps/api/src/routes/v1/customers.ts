import type { FastifyInstance } from "fastify";
import { and, desc, eq } from "drizzle-orm";
import type { Db } from "@sinkur/db";
import { customers, properties, timelineEvents } from "@sinkur/db";
import { requireDispatcher } from "../../plugins/tenant-auth.js";
import { recordTimeline } from "../../lib/timeline.js";
import { withIdempotency } from "../../lib/idempotency.js";

interface CreateCustomerBody {
  name: string;
  email?: string;
  phones?: string[];
  property?: {
    line1: string;
    city: string;
    state: string;
    postal: string;
  };
}

export async function registerCustomerRoutes(app: FastifyInstance, db: Db) {
  app.post<{ Params: { tenantId: string }; Body: CreateCustomerBody }>(
    "/v1/tenants/:tenantId/customers",
    async (request, reply) => {
      if (!requireDispatcher(request.auth)) {
        return reply.status(403).send({ error: "forbidden" });
      }
      const { tenantId } = request.params;
      const auth = request.auth!;

      const result = await withIdempotency(
        db,
        request,
        reply,
        tenantId,
        false,
        request.body,
        async () => {
          const body = request.body;
          if (!body?.name?.trim()) {
            return { status: 400, body: { error: "invalid_name" } as object };
          }

          return await db.transaction(async (tx) => {
            const [customer] = await tx
              .insert(customers)
              .values({
                tenantId,
                name: body.name.trim(),
                email: body.email,
                phones: body.phones ?? [],
              })
              .returning();

            let property = null;
            if (body.property) {
              [property] = await tx
                .insert(properties)
                .values({
                  tenantId,
                  customerId: customer!.id,
                  ...body.property,
                })
                .returning();
            }

            await recordTimeline(tx as unknown as Db, {
              tenantId,
              aggregateType: "customer",
              aggregateId: customer!.id,
              eventType: "customer_created",
              actorSubject: auth.clerkUserId,
              payload: { name: customer!.name },
            });

            return {
              status: 201,
              body: {
                id: customer!.id,
                name: customer!.name,
                email: customer!.email,
                phones: customer!.phones,
                defaultPropertyId: property?.id ?? null,
              },
            };
          });
        },
      );
      return result;
    },
  );

  app.get<{ Params: { tenantId: string } }>(
    "/v1/tenants/:tenantId/customers",
    async (request, reply) => {
      if (!requireDispatcher(request.auth)) {
        return reply.status(403).send({ error: "forbidden" });
      }
      const { tenantId } = request.params;
      const rows = await db
        .select()
        .from(customers)
        .where(eq(customers.tenantId, tenantId))
        .orderBy(desc(customers.createdAt))
        .limit(50);
      return { items: rows.map((c) => ({ id: c.id, name: c.name, email: c.email })) };
    },
  );

  app.get<{ Params: { tenantId: string; customerId: string } }>(
    "/v1/tenants/:tenantId/customers/:customerId",
    async (request, reply) => {
      if (!requireDispatcher(request.auth)) {
        return reply.status(403).send({ error: "forbidden" });
      }
      const { tenantId, customerId } = request.params;
      const [customer] = await db
        .select()
        .from(customers)
        .where(and(eq(customers.tenantId, tenantId), eq(customers.id, customerId)))
        .limit(1);
      if (!customer) return reply.status(404).send({ error: "not_found" });
      const props = await db
        .select()
        .from(properties)
        .where(eq(properties.customerId, customerId));
      return { ...customer, properties: props };
    },
  );

  app.get<{ Params: { tenantId: string; customerId: string } }>(
    "/v1/tenants/:tenantId/customers/:customerId/timeline",
    async (request, reply) => {
      if (!requireDispatcher(request.auth)) {
        return reply.status(403).send({ error: "forbidden" });
      }
      const { tenantId, customerId } = request.params;
      const items = await db
        .select()
        .from(timelineEvents)
        .where(
          and(
            eq(timelineEvents.tenantId, tenantId),
            eq(timelineEvents.aggregateType, "customer"),
            eq(timelineEvents.aggregateId, customerId),
          ),
        )
        .orderBy(desc(timelineEvents.occurredAt))
        .limit(50);
      return {
        items: items.map((e) => ({
          type: e.eventType,
          at: e.occurredAt.toISOString(),
          payload: e.payload,
        })),
      };
    },
  );
}