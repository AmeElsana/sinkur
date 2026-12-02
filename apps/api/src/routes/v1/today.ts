import type { FastifyInstance } from "fastify";
import { and, asc, eq, gte, lt, notInArray } from "drizzle-orm";
import { customers, jobs, jobAssignments, type Db } from "@sinkur/db";
import { requireDispatcher } from "../../plugins/tenant-auth.js";

export async function registerTodayRoutes(app: FastifyInstance, db: Db) {
  app.get<{ Params: { tenantId: string } }>("/v1/tenants/:tenantId/today", async (request, reply) => {
    if (!requireDispatcher(request.auth)) return reply.code(403).send({ error: "forbidden" });
    const { tenantId } = request.params;
    const customerJoin = and(eq(customers.id, jobs.customerId), eq(customers.tenantId, tenantId));
    const fields = { id: jobs.id, customerId: jobs.customerId, customer: customers.name, type: jobs.type };
    // Include the entire local calendar week in every browser time zone.
    const margin = 8 * 24 * 60 * 60 * 1000;
    const now = Date.now();
    const [visits, followups, activeJobs] = await Promise.all([
      db.select({ ...fields, at: jobAssignments.scheduledAt, technician: jobAssignments.technicianClerkUserId })
        .from(jobAssignments)
        .innerJoin(jobs, and(eq(jobs.id, jobAssignments.jobId), eq(jobs.tenantId, tenantId)))
        .innerJoin(customers, customerJoin)
        .where(and(eq(jobAssignments.tenantId, tenantId), eq(jobAssignments.active, true),
          notInArray(jobs.status, ["unscheduled", "canceled"]),
          gte(jobAssignments.scheduledAt, new Date(now - margin)),
          lt(jobAssignments.scheduledAt, new Date(now + margin))))
        .orderBy(asc(jobAssignments.scheduledAt)),
      db.select(fields).from(jobs).innerJoin(customers, customerJoin)
        .where(and(eq(jobs.tenantId, tenantId), eq(jobs.status, "unscheduled")))
        .orderBy(asc(jobs.createdAt), asc(jobs.id)),
      db.select({ ...fields, status: jobs.status, at: jobAssignments.scheduledAt, technician: jobAssignments.technicianClerkUserId })
        .from(jobs).innerJoin(customers, customerJoin)
        .leftJoin(jobAssignments, and(eq(jobAssignments.jobId, jobs.id), eq(jobAssignments.tenantId, tenantId), eq(jobAssignments.active, true)))
        .where(and(eq(jobs.tenantId, tenantId), notInArray(jobs.status, ["completed", "canceled"])))
        .orderBy(asc(jobAssignments.scheduledAt), asc(jobs.id)),
    ]);
    return { visits, followups, activeJobs };
  });
}
