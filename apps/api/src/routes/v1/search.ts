import type { FastifyInstance } from "fastify";
import { sql } from "drizzle-orm";
import type { Db } from "@sinkur/db";
import { requireDispatcher } from "../../plugins/tenant-auth.js";

export async function registerSearchRoutes(app: FastifyInstance, db: Db) {
  app.get<{ Params: { tenantId: string }; Querystring: { q?: string; limit?: string } }>(
    "/v1/tenants/:tenantId/search",
    async (request, reply) => {
      if (!requireDispatcher(request.auth)) {
        return reply.status(403).send({ error: "forbidden" });
      }
      const { tenantId } = request.params;
      const q = request.query.q?.trim() ?? "";
      const limit = Math.min(Number(request.query.limit ?? 20), 50);
      if (q.length < 2) {
        return { customers: [], jobs: [] };
      }

      const customers = await db.execute(sql`
        SELECT id, name, email
        FROM customers
        WHERE tenant_id = ${tenantId}
          AND search_vector @@ plainto_tsquery('simple', ${q})
        ORDER BY ts_rank(search_vector, plainto_tsquery('simple', ${q})) DESC
        LIMIT ${limit}
      `);

      const jobs = await db.execute(sql`
        SELECT j.id, j.status, j.customer_id, c.name AS customer_name
        FROM jobs j
        INNER JOIN customers c ON c.id = j.customer_id AND c.tenant_id = j.tenant_id
        WHERE j.tenant_id = ${tenantId}
          AND (
            j.id::text ILIKE ${`%${q}%`}
            OR c.name ILIKE ${`%${q}%`}
          )
        ORDER BY j.updated_at DESC
        LIMIT ${limit}
      `);

      return {
        customers: customers.map((row) => ({
          id: row.id,
          name: row.name,
          email: row.email,
        })),
        jobs: jobs.map((row) => ({
          id: row.id,
          status: row.status,
          customerId: row.customer_id,
          customerName: row.customer_name,
        })),
      };
    },
  );
}