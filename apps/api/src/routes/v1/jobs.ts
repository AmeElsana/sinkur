import type { FastifyInstance } from "fastify";
import { appointmentConflicts } from "../../lib/appointment-conflicts.js";
import { sql, and, desc, eq, inArray, lt, or } from "drizzle-orm";
import type { Db } from "@sinkur/db";
import {
  customers,
  jobAssignments,
  jobLinks,
  jobScopeLines,
  jobs,
  timelineEvents,
} from "@sinkur/db";
import type { JobStatus, JobTransition } from "@sinkur/domain";
import {
  TECHNICIAN_TRANSITIONS,
  isTerminal,
  nextJobStatus,
} from "@sinkur/domain";
import { requireDispatcher } from "../../plugins/tenant-auth.js";
import { recordTimeline } from "../../lib/timeline.js";
import { withIdempotency } from "../../lib/idempotency.js";
import { encodeTimeIdCursor, parseLimit, parseTimeIdCursor } from "../../lib/pagination.js";

interface CreateJobBody {
  customerId: string;
  propertyId?: string;
  type: "service_call" | "from_estimate";
  predecessorJobId?: string;
}

interface ScheduleBody {
  technicianClerkUserId: string;
  scheduledAt?: string;
}

interface TransitionBody {
  transition: JobTransition;
  note?: string;
}

export async function registerJobRoutes(app: FastifyInstance, db: Db) {
  app.post<{ Params: { tenantId: string }; Body: CreateJobBody }>(
    "/v1/tenants/:tenantId/jobs",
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
          const body = request.body;
          if (!body?.customerId) {
            return { status: 400, body: { error: "invalid_customer" } as object };
          }

          return await db.transaction(async (tx) => {
            const [customer] = await tx
              .select()
              .from(customers)
              .where(
                and(eq(customers.tenantId, tenantId), eq(customers.id, body.customerId)),
              )
              .limit(1);
            if (!customer) return { status: 404, body: { error: "customer_not_found" } };

            const [job] = await tx
              .insert(jobs)
              .values({
                tenantId,
                customerId: body.customerId,
                propertyId: body.propertyId,
                type: body.type,
                status: "unscheduled",
                predecessorJobId: body.predecessorJobId,
              })
              .returning();

            if (body.predecessorJobId) {
              await tx.insert(jobLinks).values({
                tenantId,
                predecessorJobId: body.predecessorJobId,
                successorJobId: job!.id,
                linkType: "follow_on",
              });
            }

            await recordTimeline(tx as unknown as Db, {
              tenantId,
              aggregateType: "job",
              aggregateId: job!.id,
              eventType: "job_opened",
              actorSubject: auth.clerkUserId,
              payload: { type: body.type },
            });
            await recordTimeline(tx as unknown as Db, {
              tenantId,
              aggregateType: "customer",
              aggregateId: body.customerId,
              eventType: "job_opened",
              actorSubject: auth.clerkUserId,
              payload: { jobId: job!.id },
            });

            return { status: 201, body: { id: job!.id, status: job!.status } };
          });
        },
      );
    },
  );

  app.get<{
    Params: { tenantId: string };
    Querystring: { status?: string; cursor?: string; limit?: string };
  }>("/v1/tenants/:tenantId/jobs", async (request, reply) => {
      const auth = request.auth;
      if (!auth) return reply.status(403).send({ error: "forbidden" });

      const { tenantId } = request.params;
      const statusFilter = request.query.status;
      const limit = parseLimit(request.query.limit);
      const cursor = parseTimeIdCursor(request.query.cursor);

      if (auth.role === "technician") {
        const assigned = await db
          .select({ jobId: jobAssignments.jobId })
          .from(jobAssignments)
          .where(
            and(
              eq(jobAssignments.tenantId, tenantId),
              eq(jobAssignments.technicianClerkUserId, auth.clerkUserId),
              eq(jobAssignments.active, true),
            ),
          );
        const ids = assigned.map((a) => a.jobId);
        if (ids.length === 0) return { items: [] };
        const rows = await db
          .select()
          .from(jobs)
          .where(and(eq(jobs.tenantId, tenantId), inArray(jobs.id, ids)))
          .orderBy(desc(jobs.updatedAt));
        return {
          items: rows.map((j) => ({
            id: j.id,
            status: j.status,
            customerId: j.customerId,
          })),
        };
      }

      if (!requireDispatcher(auth)) {
        return reply.status(403).send({ error: "forbidden" });
      }

      const conditions = [eq(jobs.tenantId, tenantId)];
      if (statusFilter) {
        conditions.push(eq(jobs.status, statusFilter));
      }
      if (cursor) {
        conditions.push(
          or(
            lt(jobs.updatedAt, cursor.at),
            and(eq(jobs.updatedAt, cursor.at), lt(jobs.id, cursor.id)),
          )!,
        );
      }
      const rows = await db
        .select()
        .from(jobs)
        .where(and(...conditions))
        .orderBy(desc(jobs.updatedAt), desc(jobs.id))
        .limit(limit + 1);

      const page = rows.slice(0, limit);
      const nextCursor =
        rows.length > limit
          ? encodeTimeIdCursor(page[page.length - 1]!.updatedAt, page[page.length - 1]!.id)
          : null;

      return {
        items: page.map((j) => ({
          id: j.id,
          status: j.status,
          customerId: j.customerId,
          updatedAt: j.updatedAt.toISOString(),
          legacyWorkOrderRef:j.legacyWorkOrderRef,legacyServiceDate:j.legacyServiceDate,legacyHistorical:j.legacyHistorical,legacyDescription:j.legacyDescription,
        })),
        nextCursor,
      };
    },
  );

  app.get<{ Params: { tenantId: string; jobId: string } }>(
    "/v1/tenants/:tenantId/jobs/:jobId",
    async (request, reply) => {
      const auth = request.auth;
      if (!auth) return reply.status(403).send({ error: "forbidden" });
      const { tenantId, jobId } = request.params;

      const [job] = await db
        .select()
        .from(jobs)
        .where(and(eq(jobs.tenantId, tenantId), eq(jobs.id, jobId)))
        .limit(1);
      if (!job) return reply.status(404).send({ error: "not_found" });

      if (auth.role === "technician") {
        const [assignment] = await db
          .select()
          .from(jobAssignments)
          .where(
            and(
              eq(jobAssignments.jobId, jobId),
              eq(jobAssignments.technicianClerkUserId, auth.clerkUserId),
              eq(jobAssignments.active, true),
            ),
          )
          .limit(1);
        if (!assignment) return reply.status(403).send({ error: "forbidden" });
      } else if (!requireDispatcher(auth)) {
        return reply.status(403).send({ error: "forbidden" });
      }

      return job;
    },
  );

  app.post<{ Params: { tenantId: string; jobId: string }; Body: ScheduleBody }>(
    "/v1/tenants/:tenantId/jobs/:jobId/schedule",
    async (request, reply) => {
      if (!requireDispatcher(request.auth)) {
        return reply.status(403).send({ error: "forbidden" });
      }
      const { tenantId, jobId } = request.params;
      const auth = request.auth!;

      return withIdempotency(
        db,
        request,
        reply,
        tenantId,
        true,
        request.body,
        async () =>
          applyTransition(db, tenantId, jobId, auth, "schedule", request.body),
      );
    },
  );

  app.post<{ Params: { tenantId: string; jobId: string }; Body: TransitionBody }>(
    "/v1/tenants/:tenantId/jobs/:jobId/transitions",
    async (request, reply) => {
      const auth = request.auth;
      if (!auth) return reply.status(403).send({ error: "forbidden" });
      const { tenantId, jobId } = request.params;
      const transition = request.body?.transition;
      if (!transition) {
        return reply.status(400).send({ error: "invalid_transition" });
      }

      if (auth.role === "technician") {
        if (!TECHNICIAN_TRANSITIONS.has(transition)) {
          return reply.status(403).send({ error: "forbidden_transition" });
        }
      } else if (!requireDispatcher(auth)) {
        return reply.status(403).send({ error: "forbidden" });
      }

      return withIdempotency(
        db,
        request,
        reply,
        tenantId,
        true,
        request.body,
        async () =>
          applyTransition(
            db,
            tenantId,
            jobId,
            auth,
            transition,
            request.body,
          ),
      );
    },
  );

  app.post<{
    Params: { tenantId: string; jobId: string };
    Body: { lines: { description: string; reason: string }[] };
  }>("/v1/tenants/:tenantId/jobs/:jobId/decline-additional-scope", async (request, reply) => {
    if (!requireDispatcher(request.auth)) {
      return reply.status(403).send({ error: "forbidden" });
    }
    const { tenantId, jobId } = request.params;
    const auth = request.auth!;
    const lines = request.body?.lines ?? [];
    if (lines.length === 0) {
      return reply.status(400).send({ error: "no_lines" });
    }

    return withIdempotency(
      db,
      request,
      reply,
      tenantId,
      true,
      request.body,
      async () => {
        const [job] = await db
          .select()
          .from(jobs)
          .where(and(eq(jobs.tenantId, tenantId), eq(jobs.id, jobId)))
          .limit(1);
        if (!job) return { status: 404, body: { error: "not_found" } as object };

        const inserted = await db.transaction(async (tx) => {
          const rows = [];
          for (const line of lines) {
            const [row] = await tx
              .insert(jobScopeLines)
              .values({
                tenantId,
                jobId,
                description: line.description,
                kind: "declined",
                declineReason: line.reason,
              })
              .returning();
            rows.push(row!);
          }
          await recordTimeline(tx as unknown as Db, {
            tenantId,
            aggregateType: "job",
            aggregateId: jobId,
            eventType: "scope_declined",
            actorSubject: auth.clerkUserId,
            payload: { count: rows.length },
          });
          await recordTimeline(tx as unknown as Db, {
            tenantId,
            aggregateType: "customer",
            aggregateId: job.customerId,
            eventType: "scope_declined",
            actorSubject: auth.clerkUserId,
            payload: { jobId },
          });
          return rows;
        });

        return {
          status: 200,
          body: {
            jobId,
            declinedLineIds: inserted.map((r) => r.id),
          },
        };
      },
    );
  });

  app.get<{ Params: { tenantId: string; jobId: string } }>(
    "/v1/tenants/:tenantId/jobs/:jobId/timeline",
    async (request, reply) => {
      const auth = request.auth;
      if (!auth) return reply.status(403).send({ error: "forbidden" });
      if (!requireDispatcher(auth) && auth.role !== "technician") {
        return reply.status(403).send({ error: "forbidden" });
      }
      const { tenantId, jobId } = request.params;
      const items = await db
        .select()
        .from(timelineEvents)
        .where(
          and(
            eq(timelineEvents.tenantId, tenantId),
            eq(timelineEvents.aggregateType, "job"),
            eq(timelineEvents.aggregateId, jobId),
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

async function applyTransition(
  db: Db,
  tenantId: string,
  jobId: string,
  auth: { clerkUserId: string; role: string },
  transition: JobTransition,
  body: ScheduleBody | TransitionBody,
) {
  const [job] = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.tenantId, tenantId), eq(jobs.id, jobId)))
    .limit(1);
  if (!job) return { status: 404, body: { error: "not_found" } as object };
  if (isTerminal(job.status as JobStatus)) {
    return { status: 409, body: { error: "job_terminal" } as object };
  }

  const mappedTransition =
    transition === "schedule" ? ("schedule" as const) : transition;

  const next = nextJobStatus(job.status as JobStatus, mappedTransition);
  if (!next) {
    return { status: 409, body: { error: "invalid_transition" } as object };
  }

  return await db.transaction(async (tx) => {
    const [linked] = await tx.execute<{id:string}>(sql`select id from visit_requests
      where tenant_id=${tenantId} and job_id=${jobId} and status='confirmed' for update`);
    if (linked && ["schedule","release_schedule","cancel"].includes(mappedTransition)) {
      return {status:409,body:{error:"linked_booking",message:"Release or reschedule this visit in Calendar → Booking requests first."}};
    }
    const scheduleBody = body as ScheduleBody;
    if (mappedTransition === "schedule") {
      if (!scheduleBody.technicianClerkUserId) {
        return { status: 400, body: { error: "missing_technician" } as object };
      }
      if (scheduleBody.scheduledAt && !Number.isFinite(Date.parse(scheduleBody.scheduledAt))) {
        return { status: 400, body: { error: "invalid_visit_time" } as object };
      }
    }
    if (mappedTransition==="schedule") {
      const [duration] = await tx.execute(sql`select duration_minutes from dispatch_job_requirements where tenant_id=${tenantId} and job_id=${jobId}`);
      const startsAt = scheduleBody.scheduledAt ? new Date(scheduleBody.scheduledAt) : new Date();
      const conflicts = await appointmentConflicts(tx,{tenantId,jobId,technicianClerkUserId:scheduleBody.technicianClerkUserId,
        startsAt,endsAt:new Date(+startsAt+Number(duration?.duration_minutes ?? 60)*60000)});
      if (conflicts.length) return {status:409,body:{error:"technician_busy",conflicts}};
    }
    const [updated] = await tx
      .update(jobs)
      .set({ status: next, updatedAt: new Date() })
      .where(and(eq(jobs.tenantId, tenantId), eq(jobs.id, jobId), eq(jobs.status, job.status)))
      .returning();
    if (!updated) return { status: 409, body: { error: "invalid_transition" } as object };
    if (mappedTransition === "schedule") {
      await tx.update(jobAssignments).set({ active: false })
        .where(and(eq(jobAssignments.tenantId, tenantId), eq(jobAssignments.jobId, jobId), eq(jobAssignments.active, true)));
      await tx.insert(jobAssignments).values({
        tenantId,
        jobId,
        technicianClerkUserId: scheduleBody.technicianClerkUserId,
        scheduledAt: scheduleBody.scheduledAt
          ? new Date(scheduleBody.scheduledAt)
          : new Date(),
        active: true,
      });
    }

    if (linked && mappedTransition==="complete") {
      await tx.execute(sql`update visit_requests set status='completed',version=version+1 where id=${linked.id} and tenant_id=${tenantId}`);
      await tx.execute(sql`update booking_access set revoked_at=now() where request_id=${linked.id} and tenant_id=${tenantId}`);
      await tx.execute(sql`update booking_changes set status='closed' where request_id=${linked.id} and tenant_id=${tenantId} and status='pending'`);
      await tx.execute(sql`update appointments set status='done',version=version+1 where booking_id=${linked.id} and tenant_id=${tenantId} and status='confirmed'`);
    }
    if (mappedTransition === "complete") {
      const existingPerformed = await tx
        .select()
        .from(jobScopeLines)
        .where(
          and(
            eq(jobScopeLines.tenantId, tenantId),
            eq(jobScopeLines.jobId, jobId),
            eq(jobScopeLines.kind, "performed"),
          ),
        )
        .limit(1);
      if (existingPerformed.length === 0) {
        await tx.insert(jobScopeLines).values({
          tenantId,
          jobId,
          description: "Authorized emergency scope — performed",
          kind: "performed",
        });
      }
    }

    await recordTimeline(tx as unknown as Db, {
      tenantId,
      aggregateType: "job",
      aggregateId: jobId,
      eventType: `job_${mappedTransition}`,
      actorSubject: auth.clerkUserId,
      payload: { note: (body as TransitionBody).note },
    });

    return { status: 200, body: { id: updated!.id, status: updated!.status } };
  });
}
