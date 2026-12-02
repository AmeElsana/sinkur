import type { FastifyInstance } from "fastify";
import { and, desc, eq, ilike, lt, or } from "drizzle-orm";
import type { Db } from "@sinkur/db";
import { customers, properties, timelineEvents } from "@sinkur/db";
import { requireDispatcher } from "../../plugins/tenant-auth.js";
import { recordTimeline } from "../../lib/timeline.js";
import { refreshCustomerSearchVector } from "../../lib/customer-search.js";
import { withIdempotency } from "../../lib/idempotency.js";
import { encodeTimeIdCursor, parseLimit, parseTimeIdCursor } from "../../lib/pagination.js";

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

            await refreshCustomerSearchVector(
              tx as unknown as Db,
              customer!.id,
              customer!.name,
              customer!.email,
            );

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

  app.get<{
    Params: { tenantId: string };
    Querystring: { cursor?: string; limit?: string; q?: string };
  }>("/v1/tenants/:tenantId/customers", async (request, reply) => {
    if (!requireDispatcher(request.auth)) {
      return reply.status(403).send({ error: "forbidden" });
    }
    const { tenantId } = request.params;
    const limit = parseLimit(request.query.limit);
    const q = request.query.q?.trim();
    const cursor = parseTimeIdCursor(request.query.cursor);

    const conditions = [eq(customers.tenantId, tenantId)];
    if (q && q.length >= 2) {
      conditions.push(ilike(customers.name, `%${q}%`));
    }
    if (cursor) {
      conditions.push(
        or(
          lt(customers.createdAt, cursor.at),
          and(eq(customers.createdAt, cursor.at), lt(customers.id, cursor.id)),
        )!,
      );
    }

    const rows = await db
      .select()
      .from(customers)
      .where(and(...conditions))
      .orderBy(desc(customers.createdAt), desc(customers.id))
      .limit(limit + 1);

    const page = rows.slice(0, limit);
    const nextCursor =
      rows.length > limit
        ? encodeTimeIdCursor(page[page.length - 1]!.createdAt, page[page.length - 1]!.id)
        : null;

    return {
      items: page.map((c) => ({
        id: c.id,
        name: c.name,
        email: c.email,
        createdAt: c.createdAt.toISOString(),
      })),
      nextCursor,
    };
  });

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

  app.patch<{
    Params: { tenantId: string; customerId: string };
    Body: { name?: string; email?: string | null; phones?: string[] };
  }>("/v1/tenants/:tenantId/customers/:customerId", async (request, reply) => {
    if (!requireDispatcher(request.auth)) {
      return reply.status(403).send({ error: "forbidden" });
    }
    const { tenantId, customerId } = request.params;
    const auth = request.auth!;
    const body = request.body ?? {};

    const [existing] = await db
      .select()
      .from(customers)
      .where(and(eq(customers.tenantId, tenantId), eq(customers.id, customerId)))
      .limit(1);
    if (!existing) return reply.status(404).send({ error: "not_found" });

    const name = body.name?.trim() ?? existing.name;
    const email = body.email === undefined ? existing.email : body.email;
    const phones = body.phones ?? existing.phones ?? [];

    const [updated] = await db
      .update(customers)
      .set({ name, email, phones })
      .where(eq(customers.id, customerId))
      .returning();

    await recordTimeline(db, {
      tenantId,
      aggregateType: "customer",
      aggregateId: customerId,
      eventType: "customer_updated",
      actorSubject: auth.clerkUserId,
      payload: { name: updated!.name },
    });

    await refreshCustomerSearchVector(db, customerId, updated!.name, updated!.email);

    return {
      id: updated!.id,
      name: updated!.name,
      email: updated!.email,
      phones: updated!.phones,
    };
  });

  app.post<{
    Params: { tenantId: string; customerId: string };
    Body: { line1: string; city: string; state: string; postal: string };
  }>("/v1/tenants/:tenantId/customers/:customerId/properties", async (request, reply) => {
    if (!requireDispatcher(request.auth)) {
      return reply.status(403).send({ error: "forbidden" });
    }
    const { tenantId, customerId } = request.params;
    const auth = request.auth!;
    const body = request.body;
    if (!body?.line1?.trim()) {
      return reply.status(400).send({ error: "invalid_property" });
    }

    const [customer] = await db
      .select()
      .from(customers)
      .where(and(eq(customers.tenantId, tenantId), eq(customers.id, customerId)))
      .limit(1);
    if (!customer) return reply.status(404).send({ error: "not_found" });

    const [property] = await db
      .insert(properties)
      .values({
        tenantId,
        customerId,
        line1: body.line1.trim(),
        city: body.city,
        state: body.state,
        postal: body.postal,
      })
      .returning();

    await recordTimeline(db, {
      tenantId,
      aggregateType: "customer",
      aggregateId: customerId,
      eventType: "property_added",
      actorSubject: auth.clerkUserId,
      payload: { propertyId: property!.id, line1: property!.line1 },
    });

    return reply.status(201).send(property);
  });

  app.post<{
    Params: { tenantId: string; customerId: string };
    Body: { text: string };
  }>("/v1/tenants/:tenantId/customers/:customerId/notes", async (request, reply) => {
    if (!requireDispatcher(request.auth)) {
      return reply.status(403).send({ error: "forbidden" });
    }
    const { tenantId, customerId } = request.params;
    const auth = request.auth!;
    const text = request.body?.text?.trim();
    if (!text) return reply.status(400).send({ error: "invalid_note" });

    const [customer] = await db
      .select()
      .from(customers)
      .where(and(eq(customers.tenantId, tenantId), eq(customers.id, customerId)))
      .limit(1);
    if (!customer) return reply.status(404).send({ error: "not_found" });

    await recordTimeline(db, {
      tenantId,
      aggregateType: "customer",
      aggregateId: customerId,
      eventType: "customer_note",
      actorSubject: auth.clerkUserId,
      payload: { text },
    });

    return reply.status(201).send({ status: "recorded" });
  });
}