import type { FastifyInstance } from "fastify";
import { and, asc, desc, eq, gte, ilike, inArray, lt, ne, or, sql, type SQL } from "drizzle-orm";
import { appointments, businessProfiles, customers, extractedRecords, fieldCopilotReports, jobs, properties, savedViews, staffMemberships, tasks, userPreferences, type Db } from "@sinkur/db";
import { isTerminal, isTradeId, normalizeModules, sortTasks, todayPreset, type JobStatus, type TradeId } from "@sinkur/domain";
import { requireDispatcher, requirePermission } from "../../plugins/tenant-auth.js";
const canSchedule = (a: Parameters<typeof requirePermission>[0]) => requirePermission(a, "schedule.manage", requireDispatcher);
import { appointmentConflicts } from "../../lib/appointment-conflicts.js";
import { recordTimeline } from "../../lib/timeline.js";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const day = /^\d{4}-\d{2}-\d{2}$/;
type T = { tenantId: string };
const validDay = (v: unknown) => typeof v === "string" && day.test(v) && Number.isFinite(Date.parse(v));
const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => "\\" + c);
const KINDS = ["visit", "estimate", "inspection", "follow_up", "delivery"];
const APPT_STATUS = ["planned", "confirmed", "done", "canceled"];
const PRIORITIES = ["emergency", "high", "normal", "low"];

export type TaskInput = { title?: unknown; notes?: unknown; dueOn?: unknown; jobId?: unknown; propertyId?: unknown; assigneeClerkUserId?: unknown };
export function validateTask(b: TaskInput, partial = false): { ok: true; value: Record<string, unknown> } | { ok: false; error: string } {
  const v: Record<string, unknown> = {};
  if (!partial || b.title !== undefined) { const t = text(b.title, 300); if (!t) return { ok: false, error: "title_required" }; v.title = t; }
  if (b.notes !== undefined) v.notes = b.notes === null ? null : text(b.notes, 4000);
  if (b.dueOn !== undefined) { if (b.dueOn !== null && !validDay(b.dueOn)) return { ok: false, error: "invalid_dueOn" }; v.dueOn = b.dueOn; }
  for (const k of ["jobId", "propertyId"] as const) if (b[k] !== undefined) { if (b[k] !== null && (typeof b[k] !== "string" || !uuid.test(b[k] as string))) return { ok: false, error: "invalid_" + k }; v[k] = b[k]; }
  if (b.assigneeClerkUserId !== undefined) v.assigneeClerkUserId = b.assigneeClerkUserId === null ? null : text(b.assigneeClerkUserId, 120);
  return { ok: true, value: v };
}

export function validateAppointment(b: Record<string, unknown>, partial = false): { ok: true; value: Record<string, unknown> } | { ok: false; error: string } {
  const v: Record<string, unknown> = {};
  for (const k of ["startsAt", "endsAt"] as const) {
    if (partial && b[k] === undefined) continue;
    const d = typeof b[k] === "string" ? new Date(b[k] as string) : null;
    if (!d || !Number.isFinite(d.getTime())) return { ok: false, error: "invalid_" + k };
    v[k] = d;
  }
  if (v.startsAt && v.endsAt) {
    const ms = (v.endsAt as Date).getTime() - (v.startsAt as Date).getTime();
    if (ms <= 0) return { ok: false, error: "ends_before_start" };
    if (ms > 14 * 86400_000) return { ok: false, error: "too_long" };
  }
  if (b.kind !== undefined) { if (!KINDS.includes(b.kind as string)) return { ok: false, error: "invalid_kind" }; v.kind = b.kind; }
  if (b.status !== undefined) { if (!APPT_STATUS.includes(b.status as string)) return { ok: false, error: "invalid_status" }; v.status = b.status; }
  if (b.notes !== undefined) v.notes = b.notes === null ? null : text(b.notes, 2000);
  if (b.technicianClerkUserId !== undefined) v.technicianClerkUserId = b.technicianClerkUserId === null ? null : text(b.technicianClerkUserId, 120);
  return { ok: true, value: v };
}

export async function registerOperations(app: FastifyInstance, db: Db) {
  const P = "/v1/tenants/:tenantId";
  const jobIn = async (tenantId: string, id: unknown) => {
    if (typeof id !== "string" || !uuid.test(id)) return null;
    const [j] = await db.select({ id: jobs.id, status: jobs.status, propertyId: jobs.propertyId }).from(jobs).where(and(eq(jobs.tenantId, tenantId), eq(jobs.id, id)));
    return j ?? null;
  };

  // Staff who can be assigned work (Phase 6 extends this into a full directory).
  app.get<{ Params: T }>(P + "/staff", async (req, reply) => {
    if (!requireDispatcher(req.auth)) return reply.code(403).send({ error: "forbidden" });
    return { items: await db.select({ clerkUserId: staffMemberships.clerkUserId, role: staffMemberships.role }).from(staffMemberships).where(eq(staffMemberships.tenantId, req.params.tenantId)).orderBy(asc(staffMemberships.clerkUserId)) };
  });

  // ---------- Tasks: persistent, completed below open, never regenerated once completed ----------
  app.get<{ Params: T; Querystring: { status?: string; jobId?: string; propertyId?: string; mine?: string; limit?: string } }>(P + "/tasks", async (req, reply) => {
    const auth = req.auth;
    if (!auth) return reply.code(403).send({ error: "forbidden" });
    const tech = auth.role === "technician";
    const cond: (SQL | undefined)[] = [eq(tasks.tenantId, req.params.tenantId)];
    const status = req.query.status ?? "all";
    if (status === "open" || status === "done") cond.push(eq(tasks.status, status));
    if (req.query.jobId && uuid.test(req.query.jobId)) cond.push(eq(tasks.jobId, req.query.jobId));
    if (req.query.propertyId && uuid.test(req.query.propertyId)) cond.push(eq(tasks.propertyId, req.query.propertyId));
    if (tech || req.query.mine === "1") cond.push(eq(tasks.assigneeClerkUserId, auth.clerkUserId));
    else if (!requireDispatcher(auth)) return reply.code(403).send({ error: "forbidden" });
    const limit = Math.min(Math.max(Number(req.query.limit ?? 200) || 200, 1), 500);
    // Recently completed only: keeps the list short without hiding history (history stays on the job).
    const rows = await db.select({ task: tasks, jobRef: jobs.legacyWorkOrderRef, customer: customers.name }).from(tasks)
      .leftJoin(jobs, and(eq(jobs.id, tasks.jobId), eq(jobs.tenantId, tasks.tenantId)))
      .leftJoin(customers, and(eq(customers.id, jobs.customerId), eq(customers.tenantId, tasks.tenantId)))
      .where(and(...cond, or(eq(tasks.status, "open"), gte(tasks.completedAt, new Date(Date.now() - 30 * 86400_000)), req.query.jobId ? sql`true` : sql`false`)))
      .orderBy(asc(tasks.status), asc(tasks.dueOn), desc(tasks.completedAt)).limit(limit);
    const items = sortTasks(rows.map((r) => ({ ...r.task, jobRef: r.jobRef, customer: r.customer })));
    return { items, open: items.filter((t) => t.status === "open").length };
  });

  app.post<{ Params: T; Body: TaskInput }>(P + "/tasks", async (req, reply) => {
    if (!requireDispatcher(req.auth)) return reply.code(403).send({ error: "forbidden" });
    const v = validateTask(req.body ?? {});
    if (!v.ok) return reply.code(400).send({ error: v.error });
    if (v.value.jobId && !(await jobIn(req.params.tenantId, v.value.jobId))) return reply.code(404).send({ error: "job_not_found" });
    if (v.value.propertyId) {
      const [p] = await db.select({ id: properties.id }).from(properties).where(and(eq(properties.tenantId, req.params.tenantId), eq(properties.id, v.value.propertyId as string)));
      if (!p) return reply.code(404).send({ error: "property_not_found" });
    }
    const [row] = await db.insert(tasks).values({ ...(v.value as { title: string }), tenantId: req.params.tenantId, createdBy: req.auth!.clerkUserId, source: "manual" }).returning();
    if (row!.jobId) await recordTimeline(db, { tenantId: row!.tenantId, aggregateType: "job", aggregateId: row!.jobId, eventType: "task_created", actorSubject: req.auth!.clerkUserId, payload: { taskId: row!.id, title: row!.title } });
    return reply.code(201).send({ task: row });
  });

  app.patch<{ Params: T & { id: string }; Body: TaskInput & { version?: number; status?: string } }>(P + "/tasks/:id", async (req, reply) => {
    const auth = req.auth;
    if (!auth || !uuid.test(req.params.id)) return reply.code(auth ? 404 : 403).send({ error: auth ? "not_found" : "forbidden" });
    const [t] = await db.select().from(tasks).where(and(eq(tasks.tenantId, req.params.tenantId), eq(tasks.id, req.params.id)));
    if (!t) return reply.code(404).send({ error: "not_found" });
    const dispatcher = requireDispatcher(auth);
    const body = req.body ?? {};
    // Technicians may only tick off their own tasks.
    if (!dispatcher && !(t.assigneeClerkUserId === auth.clerkUserId && Object.keys(body).every((k) => k === "status" || k === "version"))) return reply.code(403).send({ error: "forbidden" });
    const v = validateTask(body, true);
    if (!v.ok) return reply.code(400).send({ error: v.error });
    const set: Record<string, unknown> = { ...v.value, version: t.version + 1, updatedAt: new Date() };
    if (body.status !== undefined) {
      if (body.status !== "open" && body.status !== "done") return reply.code(400).send({ error: "invalid_status" });
      set.status = body.status;
      set.completedAt = body.status === "done" ? (t.completedAt ?? new Date()) : null;
      set.completedBy = body.status === "done" ? (t.completedBy ?? auth.clerkUserId) : null;
    }
    if (set.jobId && !(await jobIn(req.params.tenantId, set.jobId))) return reply.code(404).send({ error: "job_not_found" });
    const [row] = await db.update(tasks).set(set).where(and(eq(tasks.id, t.id), eq(tasks.version, typeof body.version === "number" ? body.version : -1))).returning();
    if (!row) return reply.code(409).send({ error: "version_conflict", message: "This task changed since you opened it. Reload and try again." });
    if (row.jobId && body.status && body.status !== t.status) await recordTimeline(db, { tenantId: row.tenantId, aggregateType: "job", aggregateId: row.jobId, eventType: body.status === "done" ? "task_completed" : "task_reopened", actorSubject: auth.clerkUserId, payload: { taskId: row.id, title: row.title } });
    return { task: row };
  });

  app.delete<{ Params: T & { id: string } }>(P + "/tasks/:id", async (req, reply) => {
    if (!requireDispatcher(req.auth)) return reply.code(403).send({ error: "forbidden" });
    if (!uuid.test(req.params.id)) return reply.code(404).send({ error: "not_found" });
    // System tasks keep their row (marked done) so their source key keeps them from being created again.
    const [t] = await db.select().from(tasks).where(and(eq(tasks.tenantId, req.params.tenantId), eq(tasks.id, req.params.id)));
    if (!t) return reply.code(404).send({ error: "not_found" });
    if (t.sourceKey) { await db.update(tasks).set({ status: "done", completedAt: t.completedAt ?? new Date(), completedBy: t.completedBy ?? req.auth!.clerkUserId, updatedAt: new Date(), version: t.version + 1 }).where(eq(tasks.id, t.id)); return { deleted: false, completed: true }; }
    await db.delete(tasks).where(eq(tasks.id, t.id));
    return { deleted: true };
  });

  // ---------- Appointments: many per job ----------
  const apptFields = { appointment: appointments, jobRef: jobs.legacyWorkOrderRef, jobStatus: jobs.status, customer: customers.name, customerId: customers.id, line1: properties.line1, unit: properties.unit };
  const apptQuery = (cond: SQL[]) => db.select(apptFields).from(appointments)
    .innerJoin(jobs, and(eq(jobs.id, appointments.jobId), eq(jobs.tenantId, appointments.tenantId)))
    .innerJoin(customers, and(eq(customers.id, jobs.customerId), eq(customers.tenantId, appointments.tenantId)))
    .leftJoin(properties, and(eq(properties.id, jobs.propertyId), eq(properties.tenantId, appointments.tenantId)))
    .where(and(...cond)).orderBy(asc(appointments.startsAt));
  const flatten = (rows: Awaited<ReturnType<typeof apptQuery>>) => rows.map((r) => ({ ...r.appointment, jobRef: r.jobRef, jobStatus: r.jobStatus, customer: r.customer, customerId: r.customerId, address: r.line1 ? `${r.line1}${r.unit ? ` Unit ${r.unit}` : ""}` : null }));

  app.get<{ Params: T; Querystring: { from?: string; to?: string; technician?: string; jobId?: string; includeCanceled?: string } }>(P + "/appointments", async (req, reply) => {
    const auth = req.auth;
    if (!auth) return reply.code(403).send({ error: "forbidden" });
    const cond: SQL[] = [eq(appointments.tenantId, req.params.tenantId)];
    if (req.query.jobId) { if (!uuid.test(req.query.jobId)) return reply.code(400).send({ error: "invalid_jobId" }); cond.push(eq(appointments.jobId, req.query.jobId)); }
    else {
      const from = req.query.from ? new Date(req.query.from) : new Date(Date.now() - 86400_000);
      const to = req.query.to ? new Date(req.query.to) : new Date(from.getTime() + 8 * 86400_000);
      if (!Number.isFinite(from.getTime()) || !Number.isFinite(to.getTime()) || to <= from || to.getTime() - from.getTime() > 93 * 86400_000) return reply.code(400).send({ error: "invalid_range" });
      cond.push(lt(appointments.startsAt, to), gte(appointments.endsAt, from));
    }
    if (req.query.includeCanceled !== "1") cond.push(ne(appointments.status, "canceled"));
    if (auth.role === "technician") cond.push(eq(appointments.technicianClerkUserId, auth.clerkUserId));
    else if (!requireDispatcher(auth)) return reply.code(403).send({ error: "forbidden" });
    else if (req.query.technician) cond.push(eq(appointments.technicianClerkUserId, req.query.technician));
    return { items: flatten(await apptQuery(cond)) };
  });

  const busy = { error: "technician_busy", message: "This technician is already booked. Choose another time or technician." };

  app.post<{ Params: T & { jobId: string }; Body: Record<string, unknown> }>(P + "/jobs/:jobId/appointments", async (req, reply) => {
    if (!canSchedule(req.auth)) return reply.code(403).send({ error: "forbidden" });
    const job = await jobIn(req.params.tenantId, req.params.jobId);
    if (!job) return reply.code(404).send({ error: "job_not_found" });
    if (job.status === "canceled") return reply.code(409).send({ error: "job_canceled", message: "This job is canceled. Restore it before booking visits." });
    const v = validateAppointment(req.body ?? {});
    if (!v.ok) return reply.code(400).send({ error: v.error });
    const value = v.value as { startsAt: Date; endsAt: Date; technicianClerkUserId?: string | null };
    const result = await db.transaction(async tx => {
      const conflicts = await appointmentConflicts(tx, { ...value, jobId: job.id, tenantId: req.params.tenantId, status: v.value.status as string | undefined });
      if (conflicts.length) return { conflicts, ...busy };
      const [row] = await tx.insert(appointments).values({ ...value, tenantId: req.params.tenantId, jobId: job.id, createdBy: req.auth!.clerkUserId }).returning();
      // Booking a visit never moves the job's status: dispatch transitions stay explicit.
      await recordTimeline(tx, { tenantId: req.params.tenantId, aggregateType: "job", aggregateId: job.id, eventType: "appointment_booked", actorSubject: req.auth!.clerkUserId, payload: { appointmentId: row!.id, startsAt: row!.startsAt, kind: row!.kind, technician: row!.technicianClerkUserId } });
      return { appointment: row, conflicts };
    });
    return reply.code("error" in result ? 409 : 201).send(result);
  });

  app.patch<{ Params: T & { id: string }; Body: Record<string, unknown> & { version?: number } }>(P + "/appointments/:id", async (req, reply) => {
    if (!canSchedule(req.auth)) return reply.code(403).send({ error: "forbidden" });
    if (!uuid.test(req.params.id)) return reply.code(404).send({ error: "not_found" });
    const [a] = await db.select().from(appointments).where(and(eq(appointments.tenantId, req.params.tenantId), eq(appointments.id, req.params.id)));
    if (!a) return reply.code(404).send({ error: "not_found" });
    if (a.bookingId) return reply.code(409).send({ error: "linked_booking", message: "Manage this visit in Calendar → Booking requests." });
    const v = validateAppointment(req.body ?? {}, true);
    if (!v.ok) return reply.code(400).send({ error: v.error });
    const start = (v.value.startsAt as Date | undefined) ?? a.startsAt, end = (v.value.endsAt as Date | undefined) ?? a.endsAt;
    if (end <= start) return reply.code(400).send({ error: "ends_before_start" });
    if (req.body?.version !== a.version) return reply.code(409).send({ error: "version_conflict" });
    const result = await db.transaction(async tx => {
      const slot = { ...a, ...v.value, startsAt: start, endsAt: end };
      const conflicts = await appointmentConflicts(tx, slot, a.id);
      if (conflicts.length) return { conflicts, ...busy };
      const [row] = await tx.update(appointments).set({ ...v.value, version: a.version + 1, updatedAt: new Date() })
        .where(and(eq(appointments.tenantId, a.tenantId), eq(appointments.id, a.id), eq(appointments.version, a.version))).returning();
      if (!row) return { error: "version_conflict" };
      await recordTimeline(tx, { tenantId: row.tenantId, aggregateType: "job", aggregateId: row.jobId, eventType: row.status === "canceled" && a.status !== "canceled" ? "appointment_canceled" : "appointment_updated", actorSubject: req.auth!.clerkUserId, payload: { appointmentId: row.id, before: { startsAt: a.startsAt, status: a.status, technician: a.technicianClerkUserId }, after: { startsAt: row.startsAt, status: row.status, technician: row.technicianClerkUserId } } });
      return { appointment: row, conflicts };
    });
    return reply.code("error" in result ? 409 : 200).send(result);
  });

  // ---------- Job board: current and historical jobs for list, tile and Kanban views ----------
  app.get<{ Params: T; Querystring: { status?: string; priority?: string; q?: string; customerId?: string; propertyId?: string; era?: string; limit?: string } }>(P + "/job-board", async (req, reply) => {
    if (!requireDispatcher(req.auth)) return reply.code(403).send({ error: "forbidden" });
    const { tenantId } = req.params;
    const q = req.query;
    const cond: (SQL | undefined)[] = [eq(jobs.tenantId, tenantId)];
    if (q.status) { const list = q.status.split(",").filter(Boolean).slice(0, 8); cond.push(inArray(jobs.status, list)); }
    if (q.priority && PRIORITIES.includes(q.priority)) cond.push(eq(jobs.priority, q.priority));
    if (q.customerId && uuid.test(q.customerId)) cond.push(eq(jobs.customerId, q.customerId));
    if (q.propertyId && uuid.test(q.propertyId)) cond.push(eq(jobs.propertyId, q.propertyId));
    if (q.era === "current") cond.push(eq(jobs.legacyHistorical, false), sql`${jobs.status} not in ('completed','canceled')`);
    if (q.era === "historical") cond.push(or(eq(jobs.legacyHistorical, true), inArray(jobs.status, ["completed", "canceled"])));
    if (q.q && q.q.trim().length >= 2) {
      const like = `%${escapeLike(q.q.trim().slice(0, 80))}%`;
      cond.push(or(ilike(jobs.legacyWorkOrderRef, like), ilike(jobs.legacyDescription, like), ilike(customers.name, like), ilike(properties.line1, like)));
    }
    const limit = Math.min(Math.max(Number(q.limit ?? 200) || 200, 1), 500);
    const rows = await db.select({ id: jobs.id, status: jobs.status, priority: jobs.priority, type: jobs.type, ref: jobs.legacyWorkOrderRef, description: jobs.legacyDescription, historical: jobs.legacyHistorical, serviceDate: jobs.legacyServiceDate, originalWorkOrderDate: jobs.originalWorkOrderDate, requestedCompletionDate: jobs.requestedCompletionDate, updatedAt: jobs.updatedAt, customerId: jobs.customerId, customer: customers.name, propertyId: jobs.propertyId, line1: properties.line1, unit: properties.unit, city: properties.city })
      .from(jobs).innerJoin(customers, and(eq(customers.id, jobs.customerId), eq(customers.tenantId, tenantId)))
      .leftJoin(properties, and(eq(properties.id, jobs.propertyId), eq(properties.tenantId, tenantId)))
      .where(and(...cond)).orderBy(sql`case ${jobs.priority} when 'emergency' then 0 when 'high' then 1 when 'normal' then 2 else 3 end`, desc(jobs.updatedAt)).limit(limit);
    const ids = rows.map((r) => r.id);
    const [next, open] = ids.length ? await Promise.all([
      db.select({ jobId: appointments.jobId, at: sql<string>`min(${appointments.startsAt})` }).from(appointments).where(and(eq(appointments.tenantId, tenantId), inArray(appointments.jobId, ids), gte(appointments.endsAt, new Date()), ne(appointments.status, "canceled"))).groupBy(appointments.jobId),
      db.select({ jobId: tasks.jobId, n: sql<number>`count(*)::int` }).from(tasks).where(and(eq(tasks.tenantId, tenantId), inArray(tasks.jobId, ids), eq(tasks.status, "open"))).groupBy(tasks.jobId),
    ]) : [[], []];
    const nextBy = new Map(next.map((n) => [n.jobId, n.at]));
    const openBy = new Map(open.map((n) => [n.jobId, n.n]));
    return { items: rows.map((r) => ({ ...r, address: r.line1 ? `${r.line1}${r.unit ? ` Unit ${r.unit}` : ""}${r.city ? `, ${r.city}` : ""}` : null, nextAppointment: nextBy.get(r.id) ?? null, openTasks: openBy.get(r.id) ?? 0 })) };
  });

  // ---------- Saved filters (per person) ----------
  app.get<{ Params: T; Querystring: { scope?: string } }>(P + "/saved-views", async (req, reply) => {
    if (!requireDispatcher(req.auth)) return reply.code(403).send({ error: "forbidden" });
    return { items: await db.select().from(savedViews).where(and(eq(savedViews.tenantId, req.params.tenantId), eq(savedViews.ownerClerkUserId, req.auth!.clerkUserId), eq(savedViews.scope, req.query.scope ?? "jobs"))).orderBy(asc(savedViews.name)) };
  });
  app.post<{ Params: T; Body: { name?: unknown; filters?: unknown; layout?: unknown } }>(P + "/saved-views", async (req, reply) => {
    if (!requireDispatcher(req.auth)) return reply.code(403).send({ error: "forbidden" });
    const name = text(req.body?.name, 60);
    const layout = ["list", "tile", "kanban"].includes(req.body?.layout as string) ? (req.body!.layout as string) : "list";
    const raw = req.body?.filters && typeof req.body.filters === "object" ? (req.body.filters as Record<string, unknown>) : {};
    const filters: Record<string, string> = {};
    for (const k of ["status", "priority", "q", "customerId", "propertyId", "era"]) if (typeof raw[k] === "string" && (raw[k] as string).length <= 200) filters[k] = raw[k] as string;
    if (!name) return reply.code(400).send({ error: "name_required" });
    const [row] = await db.insert(savedViews).values({ tenantId: req.params.tenantId, ownerClerkUserId: req.auth!.clerkUserId, scope: "jobs", name, filters, layout })
      .onConflictDoUpdate({ target: [savedViews.tenantId, savedViews.ownerClerkUserId, savedViews.scope, savedViews.name], set: { filters, layout } }).returning();
    return reply.code(201).send({ view: row });
  });
  app.delete<{ Params: T & { id: string } }>(P + "/saved-views/:id", async (req, reply) => {
    if (!requireDispatcher(req.auth)) return reply.code(403).send({ error: "forbidden" });
    if (!uuid.test(req.params.id)) return reply.code(404).send({ error: "not_found" });
    const rows = await db.delete(savedViews).where(and(eq(savedViews.tenantId, req.params.tenantId), eq(savedViews.id, req.params.id), eq(savedViews.ownerClerkUserId, req.auth!.clerkUserId))).returning({ id: savedViews.id });
    return rows.length ? { deleted: true } : reply.code(404).send({ error: "not_found" });
  });

  // ---------- Today layout preferences ----------
  const presetFor = async (tenantId: string) => {
    const [profile] = await db.select({ trades: businessProfiles.trades }).from(businessProfiles).where(eq(businessProfiles.tenantId, tenantId));
    return todayPreset(((profile?.trades ?? []) as string[]).filter(isTradeId) as TradeId[]);
  };
  app.get<{ Params: T }>(P + "/preferences/today", async (req, reply) => {
    if (!req.auth) return reply.code(403).send({ error: "forbidden" });
    const preset = await presetFor(req.params.tenantId);
    const [pref] = await db.select().from(userPreferences).where(and(eq(userPreferences.tenantId, req.params.tenantId), eq(userPreferences.clerkUserId, req.auth.clerkUserId)));
    return { modules: normalizeModules(pref?.todayModules, preset), preset, customized: Boolean(pref?.todayModules), briefingDismissedOn: pref?.briefingDismissedOn ?? null };
  });
  app.put<{ Params: T; Body: { modules?: unknown; reset?: boolean; dismissBriefing?: string | null } }>(P + "/preferences/today", async (req, reply) => {
    if (!req.auth) return reply.code(403).send({ error: "forbidden" });
    const preset = await presetFor(req.params.tenantId);
    const set: { todayModules?: { id: string; hidden?: boolean }[] | null; briefingDismissedOn?: string | null } = {};
    if (req.body?.reset) set.todayModules = null;
    else if (req.body?.modules !== undefined) { if (!Array.isArray(req.body.modules) || req.body.modules.length > 20) return reply.code(400).send({ error: "invalid_modules" }); set.todayModules = normalizeModules(req.body.modules, preset); }
    if (req.body?.dismissBriefing !== undefined) { if (req.body.dismissBriefing !== null && !validDay(req.body.dismissBriefing)) return reply.code(400).send({ error: "invalid_date" }); set.briefingDismissedOn = req.body.dismissBriefing; }
    if (!Object.keys(set).length) return reply.code(400).send({ error: "no_changes" });
    const [row] = await db.insert(userPreferences).values({ tenantId: req.params.tenantId, clerkUserId: req.auth.clerkUserId, ...set, updatedAt: new Date() })
      .onConflictDoUpdate({ target: [userPreferences.tenantId, userPreferences.clerkUserId], set: { ...set, updatedAt: new Date() } }).returning();
    return { modules: normalizeModules(row!.todayModules, preset), preset, customized: Boolean(row!.todayModules), briefingDismissedOn: row!.briefingDismissedOn };
  });

  // ---------- Property Book ----------
  app.get<{ Params: T; Querystring: { q?: string; limit?: string } }>(P + "/property-book", async (req, reply) => {
    if (!requireDispatcher(req.auth)) return reply.code(403).send({ error: "forbidden" });
    const { tenantId } = req.params;
    const cond: (SQL | undefined)[] = [eq(properties.tenantId, tenantId)];
    if (req.query.q && req.query.q.trim().length >= 2) { const like = `%${escapeLike(req.query.q.trim().slice(0, 80))}%`; cond.push(or(ilike(properties.line1, like), ilike(properties.city, like), ilike(customers.name, like), ilike(properties.postal, like))); }
    const rows = await db.select({ id: properties.id, line1: properties.line1, unit: properties.unit, city: properties.city, state: properties.state, postal: properties.postal, buildingKey: properties.buildingKey, customerId: properties.customerId, customer: customers.name,
      jobs: sql<number>`(select count(*)::int from jobs j where j.tenant_id = ${properties.tenantId} and j.property_id = ${properties.id})`,
      openJobs: sql<number>`(select count(*)::int from jobs j where j.tenant_id = ${properties.tenantId} and j.property_id = ${properties.id} and j.status not in ('completed','canceled'))`,
      lastActivity: sql<string | null>`(select max(j.updated_at) from jobs j where j.tenant_id = ${properties.tenantId} and j.property_id = ${properties.id})` })
      .from(properties).innerJoin(customers, and(eq(customers.id, properties.customerId), eq(customers.tenantId, tenantId)))
      .where(and(...cond)).orderBy(asc(properties.line1), asc(properties.unit)).limit(Math.min(Math.max(Number(req.query.limit ?? 300) || 300, 1), 1000));
    // Group by building. Units stay separate entries; a building with one property is a single address.
    const buildings = new Map<string, { key: string; line1: string; city: string; state: string; postal: string; units: typeof rows; openJobs: number; jobs: number; lastActivity: string | null }>();
    for (const r of rows) {
      const key = r.buildingKey ?? `${r.line1.toUpperCase()}|${r.postal}`;
      const b = buildings.get(key) ?? { key, line1: r.line1, city: r.city, state: r.state, postal: r.postal, units: [], openJobs: 0, jobs: 0, lastActivity: null };
      b.units.push(r); b.openJobs += r.openJobs; b.jobs += r.jobs;
      if (r.lastActivity && (!b.lastActivity || r.lastActivity > b.lastActivity)) b.lastActivity = r.lastActivity;
      buildings.set(key, b);
    }
    return { buildings: [...buildings.values()], properties: rows.length };
  });

  app.get<{ Params: T & { id: string } }>(P + "/properties/:id", async (req, reply) => {
    if (!requireDispatcher(req.auth)) return reply.code(403).send({ error: "forbidden" });
    if (!uuid.test(req.params.id)) return reply.code(404).send({ error: "not_found" });
    const { tenantId } = req.params;
    const [p] = await db.select({ property: properties, customer: customers.name }).from(properties).innerJoin(customers, and(eq(customers.id, properties.customerId), eq(customers.tenantId, tenantId))).where(and(eq(properties.tenantId, tenantId), eq(properties.id, req.params.id)));
    if (!p) return reply.code(404).send({ error: "not_found" });
    const prop = p.property;
    const [jobRows, siblings, taskRows, records] = await Promise.all([
      db.select({ id: jobs.id, status: jobs.status, priority: jobs.priority, ref: jobs.legacyWorkOrderRef, description: jobs.legacyDescription, historical: jobs.legacyHistorical, serviceDate: jobs.legacyServiceDate, createdAt: jobs.createdAt, updatedAt: jobs.updatedAt }).from(jobs).where(and(eq(jobs.tenantId, tenantId), eq(jobs.propertyId, prop.id))).orderBy(desc(jobs.updatedAt)).limit(200),
      prop.buildingKey ? db.select({ id: properties.id, unit: properties.unit, unitKey: properties.unitKey, customerId: properties.customerId, customer: customers.name }).from(properties).innerJoin(customers, and(eq(customers.id, properties.customerId), eq(customers.tenantId, tenantId))).where(and(eq(properties.tenantId, tenantId), eq(properties.buildingKey, prop.buildingKey), ne(properties.id, prop.id))).orderBy(asc(properties.unit), asc(properties.createdAt)) : Promise.resolve([]),
      db.select().from(tasks).where(and(eq(tasks.tenantId, tenantId), eq(tasks.propertyId, prop.id))).limit(100),
      db.select({ id: extractedRecords.id, kind: extractedRecords.kind, status: extractedRecords.status, workOrderNumber: extractedRecords.workOrderNumber, receivedAt: extractedRecords.receivedAt, senderEmail: extractedRecords.senderEmail }).from(extractedRecords).where(and(eq(extractedRecords.tenantId, tenantId), eq(extractedRecords.propertyId, prop.id))).orderBy(desc(extractedRecords.receivedAt)).limit(100),
    ]);
    const jobIds = jobRows.map((j) => j.id);
    const [appts, photos] = jobIds.length ? await Promise.all([
      flatten(await apptQuery([eq(appointments.tenantId, tenantId), inArray(appointments.jobId, jobIds)])),
      galleryFor(tenantId, jobIds),
    ]) : [[], []];
    return {
      property: prop, customer: p.customer,
      // Other units in the building, one entry per unit. The same unit on file under another customer is a likely duplicate customer.
      siblings: [...new Map(siblings.filter((x) => x.unitKey !== prop.unitKey).map((x) => [x.unitKey ?? x.id, { id: x.id, unit: x.unit }])).values()],
      sameUnitOtherCustomers: siblings.filter((x) => x.unitKey === prop.unitKey && x.customerId !== prop.customerId).map((x) => ({ propertyId: x.id, customerId: x.customerId, customer: x.customer })),
      currentJobs: jobRows.filter((j) => !j.historical && !isTerminal(j.status as JobStatus)),
      historicalJobs: jobRows.filter((j) => j.historical || isTerminal(j.status as JobStatus)),
      appointments: appts, tasks: sortTasks(taskRows.map((t) => ({ ...t }))), correspondence: records, gallery: photos,
    };
  });

  // ---------- Job workspace: appointments, tasks, correspondence and gallery in one read ----------
  async function galleryFor(tenantId: string, jobIds: string[]) {
    const rows = await db.select({ id: fieldCopilotReports.id, jobId: fieldCopilotReports.jobId, at: fieldCopilotReports.confirmedAt, photos: sql<{ mime: string; caption: string }[]>`coalesce((select jsonb_agg(jsonb_build_object('mime', p->>'mime', 'caption', p->>'caption')) from jsonb_array_elements(${fieldCopilotReports.photos}) p), '[]'::jsonb)` })
      .from(fieldCopilotReports).where(and(eq(fieldCopilotReports.tenantId, tenantId), inArray(fieldCopilotReports.jobId, jobIds))).orderBy(desc(fieldCopilotReports.confirmedAt)).limit(100);
    return rows.flatMap((r) => r.photos.map((p, index) => ({ reportId: r.id, jobId: r.jobId, index, caption: p.caption, mime: p.mime, at: r.at })));
  }

  app.get<{ Params: T & { jobId: string } }>(P + "/jobs/:jobId/workspace", async (req, reply) => {
    if (!requireDispatcher(req.auth)) return reply.code(403).send({ error: "forbidden" });
    const job = await jobIn(req.params.tenantId, req.params.jobId);
    if (!job) return reply.code(404).send({ error: "not_found" });
    const { tenantId } = req.params;
    const [appts, taskRows, records, photos, property] = await Promise.all([
      apptQuery([eq(appointments.tenantId, tenantId), eq(appointments.jobId, job.id)]).then(flatten),
      db.select().from(tasks).where(and(eq(tasks.tenantId, tenantId), eq(tasks.jobId, job.id))),
      db.select({ id: extractedRecords.id, kind: extractedRecords.kind, status: extractedRecords.status, revision: extractedRecords.revision, receivedAt: extractedRecords.receivedAt, senderEmail: extractedRecords.senderEmail, workOrderNumber: extractedRecords.workOrderNumber }).from(extractedRecords).where(and(eq(extractedRecords.tenantId, tenantId), eq(extractedRecords.jobId, job.id), inArray(extractedRecords.status, ["accepted", "duplicate"]))).orderBy(desc(extractedRecords.receivedAt)),
      galleryFor(tenantId, [job.id]),
      job.propertyId ? db.select().from(properties).where(and(eq(properties.tenantId, tenantId), eq(properties.id, job.propertyId))).then((r) => r[0] ?? null) : Promise.resolve(null),
    ]);
    return { appointments: appts, tasks: sortTasks(taskRows), correspondence: records, gallery: photos, property };
  });

  app.get<{ Params: T & { reportId: string; index: string } }>(P + "/gallery/:reportId/:index", async (req, reply) => {
    if (!requireDispatcher(req.auth)) return reply.code(403).send({ error: "forbidden" });
    const i = Number(req.params.index);
    if (!uuid.test(req.params.reportId) || !Number.isInteger(i) || i < 0 || i > 50) return reply.code(404).send({ error: "not_found" });
    const [r] = await db.select({ photos: fieldCopilotReports.photos }).from(fieldCopilotReports).where(and(eq(fieldCopilotReports.tenantId, req.params.tenantId), eq(fieldCopilotReports.id, req.params.reportId)));
    const photo = r?.photos[i];
    if (!photo || !["image/jpeg", "image/png", "image/webp"].includes(photo.mime)) return reply.code(404).send({ error: "not_found" });
    return reply.header("content-type", photo.mime).header("cache-control", "private, max-age=3600").header("x-content-type-options", "nosniff").send(Buffer.from(photo.data, "base64"));
  });
}
