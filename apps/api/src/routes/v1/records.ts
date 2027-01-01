import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import { and, desc, eq, gte, inArray, isNull, or, sql } from "drizzle-orm";
import { customers, extractedRecords, extractionRules, jobs, mailboxMessages, properties, tasks, timelineEvents, type Db } from "@sinkur/db";
import { isTerminal, normalizeStreet, normalizeUnit, type JobStatus } from "@sinkur/domain";
import { requireDispatcher, requirePermission } from "../../plugins/tenant-auth.js";
const canReview = (a: Parameters<typeof requirePermission>[0]) => requirePermission(a, "records.review", requireDispatcher);
import { recordTimeline } from "../../lib/timeline.js";
import { refreshCustomerSearchVector } from "../../lib/customer-search.js";

type Params = { tenantId: string; id: string };
type Rec = typeof extractedRecords.$inferSelect;
type Fieldish = { value: unknown; confidence?: string; evidence?: string };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Fields a person may correct. Corrections always win and are never overwritten by later syncs. */
export const CORRECTABLE = {
  kind: "enum", workOrderNumber: "text", originalWorkOrderDate: "date", requestedCompletionDate: "date", scope: "text", priority: "enum",
  customerName: "text", customerEmail: "email", customerPhone: "text", propertyLine1: "text", unit: "text", city: "text", state: "text", postal: "text",
  tenantName: "text", tenantPhone: "text", invoiceNumber: "text", invoiceTotalCents: "cents", amountDueCents: "cents", authorizationLimitCents: "cents", estimateTotalCents: "cents",
} as const;
type CorrectionKey = keyof typeof CORRECTABLE;
const KINDS = ["work_order", "service_request", "estimate", "proposal", "invoice", "receipt", "payment", "scheduling", "update", "other"];

export function validateCorrection(key: string, value: unknown): { ok: true; value: unknown } | { ok: false } {
  if (!(key in CORRECTABLE)) return { ok: false };
  if (value === null) return { ok: true, value: null };
  const type = CORRECTABLE[key as CorrectionKey];
  if (type === "cents") return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 2_147_483_647 ? { ok: true, value } : { ok: false };
  if (typeof value !== "string" || value.length > 600) return { ok: false };
  const v = value.trim();
  if (type === "date") return /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) ? { ok: true, value: v } : { ok: false };
  if (type === "email") return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) ? { ok: true, value: v.toLowerCase() } : { ok: false };
  if (key === "kind") return KINDS.includes(v) ? { ok: true, value: v } : { ok: false };
  if (key === "priority") return ["emergency", "high", "normal"].includes(v) ? { ok: true, value: v } : { ok: false };
  if (key === "unit") return { ok: true, value: normalizeUnit(v) };
  return { ok: true, value: v };
}

/** The values Sinkur will use: extracted data with manual corrections laid over it. */
export function effective(r: Pick<Rec, "data" | "corrections" | "kind" | "priority">) {
  const d = r.data as Record<string, Fieldish | undefined> & { property?: { value: { line1: string; unit: string | null; city: string | null; state: string | null; postal: string | null } } };
  const c = r.corrections as Partial<Record<CorrectionKey, unknown>>;
  const pick = <T,>(key: CorrectionKey, extracted: T | undefined): { value: T | null; source: "manual" | "extracted" | "missing" } =>
    key in c ? { value: (c[key] as T) ?? null, source: "manual" } : extracted !== undefined && extracted !== null ? { value: extracted, source: "extracted" } : { value: null, source: "missing" };
  const party = (d.customer?.value ?? d.propertyManager?.value) as { name?: string | null; email?: string | null; phone?: string | null } | undefined;
  const tenant = d.tenant?.value as { name?: string | null; phone?: string | null } | undefined;
  const p = d.property?.value;
  return {
    kind: pick<string>("kind", r.kind),
    priority: pick<string>("priority", r.priority),
    workOrderNumber: pick<string>("workOrderNumber", d.workOrderNumber?.value as string | undefined),
    originalWorkOrderDate: pick<string>("originalWorkOrderDate", d.originalWorkOrderDate?.value as string | undefined),
    requestedCompletionDate: pick<string>("requestedCompletionDate", d.requestedCompletionDate?.value as string | undefined),
    scope: pick<string>("scope", d.scope?.value as string | undefined),
    customerName: pick<string>("customerName", party?.name ?? undefined),
    customerEmail: pick<string>("customerEmail", party?.email ?? undefined),
    customerPhone: pick<string>("customerPhone", party?.phone ?? undefined),
    propertyLine1: pick<string>("propertyLine1", p?.line1),
    unit: pick<string>("unit", p?.unit ?? undefined),
    city: pick<string>("city", p?.city ?? undefined),
    state: pick<string>("state", p?.state ?? undefined),
    postal: pick<string>("postal", p?.postal ?? undefined),
    tenantName: pick<string>("tenantName", tenant?.name ?? undefined),
    tenantPhone: pick<string>("tenantPhone", tenant?.phone ?? undefined),
    invoiceNumber: pick<string>("invoiceNumber", d.invoiceNumber?.value as string | undefined),
    invoiceTotalCents: pick<number>("invoiceTotalCents", d.invoiceTotalCents?.value as number | undefined),
    amountDueCents: pick<number>("amountDueCents", d.amountDueCents?.value as number | undefined),
    authorizationLimitCents: pick<number>("authorizationLimitCents", d.authorizationLimitCents?.value as number | undefined),
    estimateTotalCents: pick<number>("estimateTotalCents", d.estimateTotalCents?.value as number | undefined),
  };
}
type Effective = ReturnType<typeof effective>;

const keysFor = (e: Effective) => {
  if (!e.propertyLine1.value) return null;
  const display = e.propertyLine1.value.replace(/\s+/g, " ").trim();
  const building = `${normalizeStreet(display)}|${e.postal.value ?? e.city.value?.toUpperCase() ?? ""}`;
  const unit = normalizeUnit(e.unit.value);
  return { display, unit, building, unitKey: `${building}|${unit ?? ""}` };
};

/** A status claimed in email that disagrees with the job is shown as a conflict; Sinkur never changes job status from email. */
export function statusConflict(claim: string | undefined, jobStatus: JobStatus | null) {
  if (!claim || !jobStatus) return null;
  if (claim === "completed" && !isTerminal(jobStatus)) return "Email says the work is complete, but the job is still open. Confirm before closing it.";
  if (claim === "requested" && jobStatus === "completed") return "New request on a completed job. It may be a follow-up visit; the completed job was not reopened.";
  if (claim === "canceled" && jobStatus !== "canceled") return "Email says the work was canceled. Confirm before canceling the job.";
  return null;
}

export async function registerRecords(app: FastifyInstance, db: Db) {
  const root = "/v1/tenants/:tenantId/records";
  const load = async (tenantId: string, id: string) => {
    if (!uuid.test(id)) return null;
    const [r] = await db.select().from(extractedRecords).where(and(eq(extractedRecords.tenantId, tenantId), eq(extractedRecords.id, id)));
    return r ?? null;
  };
  const audit = (tenantId: string, id: string, eventType: string, actor: string, payload: Record<string, unknown>) =>
    recordTimeline(db, { tenantId, aggregateType: "record", aggregateId: id, eventType, actorSubject: actor, payload });

  app.get<{ Params: Params; Querystring: { status?: string; kind?: string; limit?: string } }>(root, async (req, reply) => {
    if (!requireDispatcher(req.auth)) return reply.code(403).send({ error: "forbidden" });
    const status = req.query.status ?? "pending_review";
    const limit = Math.min(Math.max(Number(req.query.limit ?? 100) || 100, 1), 500);
    const rows = await db.select().from(extractedRecords)
      .where(and(eq(extractedRecords.tenantId, req.params.tenantId), status === "all" ? undefined : eq(extractedRecords.status, status), req.query.kind ? eq(extractedRecords.kind, req.query.kind) : undefined))
      .orderBy(desc(extractedRecords.receivedAt)).limit(limit);
    return { records: rows.map((r) => ({ id: r.id, kind: r.kind, status: r.status, priority: r.priority, score: r.score, workOrderNumber: r.workOrderNumber, revision: r.revision, receivedAt: r.receivedAt, senderEmail: r.senderEmail, jobId: r.jobId, fields: effective(r), warnings: (r.data as { warnings?: string[] }).warnings ?? [] })) };
  });

  app.get<{ Params: Params; Querystring: { hours?: string } }>(root + "/summary", async (req, reply) => {
    if (!requireDispatcher(req.auth)) return reply.code(403).send({ error: "forbidden" });
    const hours = Math.min(Math.max(Number(req.query.hours ?? 24) || 24, 1), 24 * 14);
    const since = new Date(Date.now() - hours * 3600_000);
    const rows = await db.select({ status: extractedRecords.status, kind: extractedRecords.kind, priority: extractedRecords.priority, createdAt: extractedRecords.createdAt, reviewedAt: extractedRecords.reviewedAt })
      .from(extractedRecords).where(and(eq(extractedRecords.tenantId, req.params.tenantId), or(gte(extractedRecords.createdAt, since), gte(extractedRecords.reviewedAt, since), eq(extractedRecords.status, "pending_review"))));
    const fresh = rows.filter((r) => r.createdAt >= since);
    const byKind: Record<string, number> = {};
    for (const r of fresh.filter((r) => r.status !== "ignored")) byKind[r.kind] = (byKind[r.kind] ?? 0) + 1;
    return {
      hours,
      newRecords: fresh.filter((r) => r.status !== "ignored").length,
      filteredPersonalOrMarketing: fresh.filter((r) => r.status === "ignored").length,
      duplicatesCollapsed: fresh.filter((r) => r.status === "duplicate").length,
      awaitingReview: rows.filter((r) => r.status === "pending_review").length,
      urgentAwaiting: rows.filter((r) => r.status === "pending_review" && r.priority === "emergency").length,
      reviewedInPeriod: rows.filter((r) => r.reviewedAt && r.reviewedAt >= since).length,
      byKind,
    };
  });

  app.get<{ Params: Params }>(root + "/:id", async (req, reply) => {
    if (!requireDispatcher(req.auth)) return reply.code(403).send({ error: "forbidden" });
    const r = await load(req.params.tenantId, req.params.id);
    if (!r) return reply.code(404).send({ error: "not_found" });
    const [source] = r.sourceType === "message" ? await db.select({ subject: mailboxMessages.subject, body: mailboxMessages.body, senderEmail: mailboxMessages.senderEmail, senderName: mailboxMessages.senderName, sentAt: mailboxMessages.sentAt, mailboxAddress: mailboxMessages.mailboxAddress, attachmentNames: mailboxMessages.attachmentNames }).from(mailboxMessages).where(and(eq(mailboxMessages.tenantId, r.tenantId), eq(mailboxMessages.id, r.sourceId))) : [];
    const related = await db.select({ id: extractedRecords.id, status: extractedRecords.status, revision: extractedRecords.revision, receivedAt: extractedRecords.receivedAt, kind: extractedRecords.kind, duplicateOfId: extractedRecords.duplicateOfId })
      .from(extractedRecords).where(and(eq(extractedRecords.tenantId, r.tenantId), or(r.workOrderNumber ? eq(extractedRecords.workOrderNumber, r.workOrderNumber) : sql`false`, eq(extractedRecords.duplicateOfId, r.id), r.duplicateOfId ? eq(extractedRecords.id, r.duplicateOfId) : sql`false`)));
    const [job] = r.jobId ? await db.select({ id: jobs.id, status: jobs.status, legacyWorkOrderRef: jobs.legacyWorkOrderRef }).from(jobs).where(and(eq(jobs.tenantId, r.tenantId), eq(jobs.id, r.jobId))) : [];
    const claim = ((r.data as { statusClaim?: { value: string } }).statusClaim)?.value;
    const history = await db.select().from(timelineEvents).where(and(eq(timelineEvents.tenantId, r.tenantId), eq(timelineEvents.aggregateType, "record"), eq(timelineEvents.aggregateId, r.id))).orderBy(desc(timelineEvents.occurredAt)).limit(50);
    // Same unit, other open records: possible duplicates the person may merge.
    const sameUnit = r.unitKey ? await db.select({ id: extractedRecords.id, workOrderNumber: extractedRecords.workOrderNumber, receivedAt: extractedRecords.receivedAt, status: extractedRecords.status }).from(extractedRecords)
      .where(and(eq(extractedRecords.tenantId, r.tenantId), eq(extractedRecords.unitKey, r.unitKey), inArray(extractedRecords.status, ["pending_review", "accepted"]), sql`${extractedRecords.id} <> ${r.id}`)).limit(10) : [];
    return { record: { ...r, fields: effective(r) }, source: source ?? null, related: related.filter((x) => x.id !== r.id), sameUnit, job: job ?? null, conflict: statusConflict(claim, (job?.status as JobStatus) ?? null), history };
  });

  // Inline corrections. Optimistic locking by version; history goes to the timeline; null restores the extracted value.
  app.patch<{ Params: Params; Body: { version?: number; corrections?: Record<string, unknown> } }>(root + "/:id", async (req, reply) => {
    if (!canReview(req.auth)) return reply.code(403).send({ error: "forbidden" });
    const r = await load(req.params.tenantId, req.params.id);
    if (!r) return reply.code(404).send({ error: "not_found" });
    const changes = req.body?.corrections;
    if (!changes || typeof changes !== "object" || !Object.keys(changes).length) return reply.code(400).send({ error: "no_changes" });
    const next: Record<string, unknown> = { ...r.corrections };
    const before: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(changes)) {
      const checked = validateCorrection(k, v);
      if (!checked.ok) return reply.code(400).send({ error: "invalid_correction", field: k });
      before[k] = k in r.corrections ? r.corrections[k] : (effective(r) as Record<string, { value: unknown }>)[k]?.value ?? null;
      if (checked.value === null && v === null) delete next[k]; else next[k] = checked.value;
    }
    const fields = effective({ ...r, corrections: next });
    const keys = keysFor(fields);
    if ((r.jobId || r.propertyId) && keys?.unitKey !== keysFor(effective(r))?.unitKey) {
      return reply.code(409).send({ error: "linked_record", message: "Return this record to review before changing its location." });
    }
    const [row] = await db.update(extractedRecords).set({
      corrections: next, version: r.version + 1, updatedAt: new Date(),
      buildingKey: keys?.building ?? null, unitKey: keys?.unitKey ?? null, workOrderNumber: fields.workOrderNumber.value,
      ...(next.kind ? { kind: String(next.kind) } : {}), ...(next.priority ? { priority: String(next.priority) } : {}),
    })
      .where(and(eq(extractedRecords.id, r.id), eq(extractedRecords.version, req.body?.version ?? -1))).returning();
    if (!row) return reply.code(409).send({ error: "version_conflict", message: "This record changed since you opened it. Reload and try again." });
    await audit(r.tenantId, r.id, "record_corrected", req.auth!.clerkUserId, { before, after: changes });
    return { record: { ...row, fields: effective(row) } };
  });

  async function accept(tenantId: string, r: Rec, actor: string, opts: { customerId?: string | null; jobId?: string | null; createJob?: boolean }) {
    return db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"record:" + tenantId}))`);
      const [fresh] = await tx.select().from(extractedRecords).where(eq(extractedRecords.id, r.id)).for("update");
      if (!fresh || fresh.status !== "pending_review") throw Object.assign(new Error("not_pending"), { code: 409, error: "not_pending" });
      const e = effective(fresh);
      // Customer: explicit choice, remembered rule, exact email match, or a new customer from the reviewed fields.
      let customerId = opts.customerId ?? fresh.customerId ?? null;
      if (customerId) {
        const [c] = await tx.select({ id: customers.id }).from(customers).where(and(eq(customers.tenantId, tenantId), eq(customers.id, customerId)));
        if (!c) throw Object.assign(new Error("customer_not_found"), { code: 400, error: "customer_not_found" });
      } else if (e.customerEmail.value) {
        const [c] = await tx.select({ id: customers.id }).from(customers).where(and(eq(customers.tenantId, tenantId), sql`lower(${customers.email}) = ${String(e.customerEmail.value).toLowerCase()}`)).limit(1);
        customerId = c?.id ?? null;
      }
      let customerCreated = false;
      if (!customerId) {
        const name = String(e.customerName.value ?? e.customerEmail.value ?? "").trim();
        if (!name) throw Object.assign(new Error("Choose an existing customer or enter a customer name before accepting."), { code: 400, error: "customer_required" });
        const [c] = await tx.insert(customers).values({ tenantId, name: name.slice(0, 180), email: (e.customerEmail.value as string | null) ?? null, phones: e.customerPhone.value ? [String(e.customerPhone.value)] : [] }).returning();
        customerId = c!.id;
        customerCreated = true;
        await refreshCustomerSearchVector(tx as unknown as Db, c!.id, c!.name, c!.email);
        await recordTimeline(tx as unknown as Db, { tenantId, aggregateType: "customer", aggregateId: c!.id, eventType: "customer_created", actorSubject: actor, payload: { source: "email_record", recordId: fresh.id } });
      }
      // Property: matched by exact unit key only. Distinct units never share a property.
      let propertyId: string | null = null;
      const keys = keysFor(e);
      if (e.unit.value && !keys) {
        throw Object.assign(new Error("Enter the street address before accepting a record for a specific unit."), { code: 400, error: "address_required" });
      }
      if (keys) {
        const [p] = await tx.select({ id: properties.id }).from(properties).where(and(eq(properties.tenantId, tenantId), eq(properties.customerId, customerId), eq(properties.unitKey, keys.unitKey))).limit(1);
        propertyId = p?.id ?? (await tx.insert(properties).values({ tenantId, customerId, line1: keys.display, unit: keys.unit, city: String(e.city.value ?? ""), state: String(e.state.value ?? ""), postal: String(e.postal.value ?? ""), buildingKey: keys.building, unitKey: keys.unitKey }).returning({ id: properties.id }))[0]!.id;
      }
      // A split or correction may retain both the work order and the revision
      // pointer. Recheck the actual job's customer and property in both lookups.
      const sameSite = and(eq(jobs.tenantId, tenantId), eq(jobs.customerId, customerId),
        propertyId ? eq(jobs.propertyId, propertyId) : isNull(jobs.propertyId));
      let jobId = opts.jobId ?? null;
      let linkedExisting = false;
      if (!jobId && fresh.revisionOfId) {
        const [prev] = await tx.select({ jobId: jobs.id }).from(extractedRecords)
          .innerJoin(jobs, eq(jobs.id, extractedRecords.jobId))
          .where(and(eq(extractedRecords.tenantId, tenantId), eq(extractedRecords.id, fresh.revisionOfId), sameSite));
        jobId = prev?.jobId ?? null;
      }
      if (!jobId && e.workOrderNumber.value) {
        const [j] = await tx.select({ id: jobs.id }).from(jobs).where(and(sameSite, eq(jobs.legacyWorkOrderRef, e.workOrderNumber.value))).limit(1);
        jobId = j?.id ?? null;
      }
      if (jobId) {
        const [j] = await tx.select({ id: jobs.id, status: jobs.status, customerId: jobs.customerId, propertyId: jobs.propertyId }).from(jobs).where(and(eq(jobs.tenantId, tenantId), eq(jobs.id, jobId)));
        if (!j) throw Object.assign(new Error("job_not_found"), { code: 400, error: "job_not_found" });
        if (j.customerId !== customerId || (propertyId && j.propertyId !== propertyId)) {
          throw Object.assign(new Error("This job belongs to a different customer or property."), { code: 409, error: "job_mismatch" });
        }
        linkedExisting = true;
        // Linking never reopens or edits a job: closed jobs stay closed, manual job edits stay as they are.
        await recordTimeline(tx as unknown as Db, { tenantId, aggregateType: "job", aggregateId: j.id, eventType: "correspondence_linked", actorSubject: actor, payload: { recordId: fresh.id, kind: e.kind.value, revision: fresh.revision, jobStatusUnchanged: j.status } });
      } else if (opts.createJob !== false && ["work_order", "service_request", "scheduling", "estimate", "proposal"].includes(String(e.kind.value))) {
        const priority = ["emergency", "high", "normal"].includes(String(e.priority.value)) ? String(e.priority.value) : "normal";
        const [j] = await tx.insert(jobs).values({ tenantId, customerId, propertyId, status: "unscheduled", type: "service_call", priority, originalWorkOrderDate: (e.originalWorkOrderDate.value as string | null) ?? null, requestedCompletionDate: (e.requestedCompletionDate.value as string | null) ?? null, legacyWorkOrderRef: (e.workOrderNumber.value as string | null) ?? null, legacyDescription: (e.scope.value as string | null)?.slice(0, 2000) ?? null }).returning({ id: jobs.id });
        jobId = j!.id;
        // Re-accepting the same work at this property must not regenerate a completed task.
        const source = e.workOrderNumber.value ? `wo:${e.workOrderNumber.value.toUpperCase()}:${customerId}` : `record:${fresh.revisionOfId ?? fresh.id}`;
        const taskKey = `job:${source}${propertyId ? `:property:${propertyId}` : ""}:schedule`;
        await tx.insert(tasks).values({ tenantId, jobId, propertyId, title: `Schedule ${e.workOrderNumber.value ? `work order ${e.workOrderNumber.value}` : "new request"}${priority === "emergency" ? " (emergency)" : ""}`, dueOn: (e.requestedCompletionDate.value as string | null) ?? null, source: "record", sourceKey: taskKey, createdBy: actor }).onConflictDoNothing();
        await recordTimeline(tx as unknown as Db, { tenantId, aggregateType: "job", aggregateId: j!.id, eventType: "job_created", actorSubject: actor, payload: { source: "email_record", recordId: fresh.id, originalWorkOrderDate: e.originalWorkOrderDate.value, requestedCompletionDate: e.requestedCompletionDate.value, priority: e.priority.value } });
      }
      const [row] = await tx.update(extractedRecords).set({ status: "accepted", customerId, propertyId, jobId, buildingKey: keys?.building ?? null, unitKey: keys?.unitKey ?? null, reviewedAt: new Date(), reviewedBy: actor, version: fresh.version + 1, updatedAt: new Date() }).where(eq(extractedRecords.id, fresh.id)).returning();
      // Copies of the same content follow the accepted record.
      await tx.update(extractedRecords).set({ jobId, customerId, updatedAt: new Date() }).where(and(eq(extractedRecords.tenantId, tenantId), eq(extractedRecords.duplicateOfId, fresh.id), keys ? eq(extractedRecords.unitKey, keys.unitKey) : isNull(extractedRecords.unitKey)));
      await recordTimeline(tx as unknown as Db, { tenantId, aggregateType: "record", aggregateId: fresh.id, eventType: "record_accepted", actorSubject: actor, payload: { jobId, customerId, propertyId, customerCreated, linkedExisting } });
      return { record: row!, jobId, customerId, propertyId, customerCreated, linkedExisting };
    });
  }

  app.post<{ Params: Params; Body: { customerId?: string; jobId?: string; createJob?: boolean } }>(root + "/:id/accept", async (req, reply) => {
    if (!canReview(req.auth)) return reply.code(403).send({ error: "forbidden" });
    const r = await load(req.params.tenantId, req.params.id);
    if (!r) return reply.code(404).send({ error: "not_found" });
    for (const k of ["customerId", "jobId"] as const) if (req.body?.[k] !== undefined && (typeof req.body[k] !== "string" || !uuid.test(req.body[k]!))) return reply.code(400).send({ error: "invalid_" + k });
    try { return await accept(req.params.tenantId, r, req.auth!.clerkUserId, req.body ?? {}); }
    catch (e) {
      const err = e as Error & { code?: unknown; error?: string };
      // Database errors carry SQLSTATE strings. Only map our own HTTP errors here.
      if (err.code !== 400 && err.code !== 409) throw e;
      return reply.code(err.code).send({ error: err.error ?? "accept_failed", message: err.message });
    }
  });

  // Reversible status changes. Accepted records can be reopened; jobs and customers created are kept (with history).
  const transitions: Record<string, { from: string[]; to: string; event: string }> = {
    reject: { from: ["pending_review"], to: "rejected", event: "record_rejected" },
    restore: { from: ["rejected", "ignored", "duplicate", "superseded"], to: "pending_review", event: "record_restored" },
    reopen: { from: ["accepted"], to: "pending_review", event: "record_reopened" },
  };
  for (const [action, t] of Object.entries(transitions)) {
    app.post<{ Params: Params; Body: { reason?: string } }>(`${root}/:id/${action}`, async (req, reply) => {
      if (!canReview(req.auth)) return reply.code(403).send({ error: "forbidden" });
      const r = await load(req.params.tenantId, req.params.id);
      if (!r) return reply.code(404).send({ error: "not_found" });
      if (!t.from.includes(r.status)) return reply.code(409).send({ error: "invalid_state", status: r.status });
      const [row] = await db.update(extractedRecords).set({ status: t.to, ...(t.to === "pending_review" ? { duplicateOfId: null, jobId: null, propertyId: null } : {}), version: r.version + 1, reviewedAt: action === "reject" ? new Date() : r.reviewedAt, reviewedBy: action === "reject" ? req.auth!.clerkUserId : r.reviewedBy, updatedAt: new Date() }).where(and(eq(extractedRecords.id, r.id), eq(extractedRecords.version, r.version))).returning();
      if (!row) return reply.code(409).send({ error: "version_conflict" });
      await audit(r.tenantId, r.id, t.event, req.auth!.clerkUserId, { from: r.status, reason: typeof req.body?.reason === "string" ? req.body.reason.slice(0, 300) : null, previousJobId: action === "reopen" ? r.jobId : undefined });
      return { record: row };
    });
  }

  // Merge: this record is the same work as another; it becomes a linked duplicate (restorable).
  app.post<{ Params: Params; Body: { intoId?: string } }>(root + "/:id/merge", async (req, reply) => {
    if (!canReview(req.auth)) return reply.code(403).send({ error: "forbidden" });
    const r = await load(req.params.tenantId, req.params.id);
    const into = req.body?.intoId ? await load(req.params.tenantId, req.body.intoId) : null;
    if (!r || !into || into.id === r.id) return reply.code(404).send({ error: "not_found" });
    if (r.status !== "pending_review" || !["pending_review", "accepted"].includes(into.status)) return reply.code(409).send({ error: "invalid_state" });
    if (r.unitKey && into.unitKey && r.unitKey !== into.unitKey) return reply.code(409).send({ error: "different_units", message: "These records are for different units and cannot be merged." });
    const [row] = await db.update(extractedRecords).set({ status: "duplicate", duplicateOfId: into.id, jobId: into.jobId, customerId: into.customerId, version: r.version + 1, updatedAt: new Date() }).where(eq(extractedRecords.id, r.id)).returning();
    if (into.jobId) await recordTimeline(db, { tenantId: r.tenantId, aggregateType: "job", aggregateId: into.jobId, eventType: "correspondence_linked", actorSubject: req.auth!.clerkUserId, payload: { recordId: r.id, merged: true } });
    await audit(r.tenantId, r.id, "record_merged", req.auth!.clerkUserId, { intoId: into.id });
    return { record: row };
  });

  // Split: one email covers two units or jobs; create a second record for the other unit.
  app.post<{ Params: Params; Body: { unit?: string; scope?: string } }>(root + "/:id/split", async (req, reply) => {
    if (!canReview(req.auth)) return reply.code(403).send({ error: "forbidden" });
    const r = await load(req.params.tenantId, req.params.id);
    if (!r) return reply.code(404).send({ error: "not_found" });
    const unit = normalizeUnit(typeof req.body?.unit === "string" ? req.body.unit : "");
    if (!unit) return reply.code(400).send({ error: "unit_required" });
    const corrections: Record<string, unknown> = { ...r.corrections, unit, ...(typeof req.body?.scope === "string" && req.body.scope.trim() ? { scope: req.body.scope.trim().slice(0, 600) } : {}) };
    const keys = keysFor(effective({ ...r, corrections }));
    const [row] = await db.insert(extractedRecords).values({
      ...r, id: randomUUID(), sourceFingerprint: `${r.sourceFingerprint}:split:${randomUUID()}`, contentFingerprint: `${r.contentFingerprint}:split:${unit}`,
      corrections, buildingKey: keys?.building ?? null, unitKey: keys?.unitKey ?? null, propertyId: null,
      status: "pending_review", jobId: null, duplicateOfId: null, revisionOfId: null, revision: 1,
      reviewedAt: null, reviewedBy: null, version: 1, createdAt: new Date(), updatedAt: new Date(),
    }).returning();
    await audit(r.tenantId, r.id, "record_split", req.auth!.clerkUserId, { newRecordId: row!.id, unit });
    return { record: row };
  });

  // Move correspondence to a different job (wrong job match).
  app.post<{ Params: Params; Body: { jobId?: string } }>(root + "/:id/move", async (req, reply) => {
    if (!canReview(req.auth)) return reply.code(403).send({ error: "forbidden" });
    const r = await load(req.params.tenantId, req.params.id);
    if (!r) return reply.code(404).send({ error: "not_found" });
    if (!req.body?.jobId || !uuid.test(req.body.jobId)) return reply.code(400).send({ error: "invalid_jobId" });
    const [j] = await db.select({ id: jobs.id, customerId: jobs.customerId, propertyId: jobs.propertyId, unitKey: properties.unitKey })
      .from(jobs).leftJoin(properties, and(eq(properties.tenantId, r.tenantId), eq(properties.id, jobs.propertyId)))
      .where(and(eq(jobs.tenantId, r.tenantId), eq(jobs.id, req.body.jobId)));
    if (!j) return reply.code(404).send({ error: "job_not_found" });
    if (!["accepted", "duplicate"].includes(r.status)) return reply.code(409).send({ error: "invalid_state" });
    const keys = keysFor(effective(r));
    if ((r.customerId && r.customerId !== j.customerId) || (keys && keys.unitKey !== j.unitKey)) {
      return reply.code(409).send({ error: "job_mismatch", message: "Return this record to review to change its customer or property." });
    }
    const [row] = await db.update(extractedRecords).set({ jobId: j.id, customerId: j.customerId, propertyId: j.propertyId, version: r.version + 1, updatedAt: new Date() })
      .where(and(eq(extractedRecords.id, r.id), eq(extractedRecords.version, r.version))).returning();
    if (!row) return reply.code(409).send({ error: "version_conflict" });
    for (const [jobId, eventType] of [[r.jobId, "correspondence_moved_out"], [j.id, "correspondence_linked"]] as const) if (jobId) await recordTimeline(db, { tenantId: r.tenantId, aggregateType: "job", aggregateId: jobId, eventType, actorSubject: req.auth!.clerkUserId, payload: { recordId: r.id, fromJobId: r.jobId, toJobId: j.id } });
    await audit(r.tenantId, r.id, "record_moved", req.auth!.clerkUserId, { fromJobId: r.jobId, toJobId: j.id });
    return { record: row };
  });

  // "Fix once or remember": a rule for this sender applies to future mail and to records still awaiting review.
  app.post<{ Params: Params; Body: { scope?: "sender_email" | "sender_domain"; classification?: "business" | "personal" | "marketing"; ignore?: boolean; customerId?: string } }>(root + "/:id/remember", async (req, reply) => {
    if (!canReview(req.auth)) return reply.code(403).send({ error: "forbidden" });
    const r = await load(req.params.tenantId, req.params.id);
    if (!r || !r.senderEmail) return reply.code(404).send({ error: "not_found" });
    const scope = req.body?.scope === "sender_domain" ? "sender_domain" : "sender_email";
    const value = scope === "sender_email" ? r.senderEmail : r.senderEmail.split("@")[1]!;
    const action: { classification?: "business" | "personal" | "marketing"; ignore?: boolean; customerId?: string } = {};
    if (req.body?.classification && ["business", "personal", "marketing"].includes(req.body.classification)) action.classification = req.body.classification;
    if (req.body?.ignore === true) action.ignore = true;
    if (req.body?.customerId) {
      if (!uuid.test(req.body.customerId)) return reply.code(400).send({ error: "invalid_customerId" });
      const [c] = await db.select({ id: customers.id }).from(customers).where(and(eq(customers.tenantId, r.tenantId), eq(customers.id, req.body.customerId)));
      if (!c) return reply.code(404).send({ error: "customer_not_found" });
      action.customerId = c.id;
    }
    if (!Object.keys(action).length) return reply.code(400).send({ error: "no_action" });
    await db.update(extractionRules).set({ revokedAt: new Date() }).where(and(eq(extractionRules.tenantId, r.tenantId), eq(extractionRules.matchType, scope), eq(extractionRules.matchValue, value), isNull(extractionRules.revokedAt)));
    const [rule] = await db.insert(extractionRules).values({ tenantId: r.tenantId, matchType: scope, matchValue: value, action, createdBy: req.auth!.clerkUserId }).returning();
    const sameSender = scope === "sender_email" ? eq(extractedRecords.senderEmail, value) : sql`split_part(${extractedRecords.senderEmail}, '@', 2) = ${value}`;
    const affected = await db.update(extractedRecords).set({
      ...(action.ignore || (action.classification && action.classification !== "business") ? { status: "ignored", classification: action.classification ?? "business" } : {}),
      ...(action.customerId ? { customerId: action.customerId } : {}), updatedAt: new Date(),
    }).where(and(eq(extractedRecords.tenantId, r.tenantId), eq(extractedRecords.status, "pending_review"), sameSender)).returning({ id: extractedRecords.id });
    await audit(r.tenantId, r.id, "rule_created", req.auth!.clerkUserId, { ruleId: rule!.id, scope, value, action, appliedTo: affected.length });
    return { rule, appliedTo: affected.length };
  });

  app.delete<{ Params: Params }>("/v1/tenants/:tenantId/extraction-rules/:id", async (req, reply) => {
    if (!canReview(req.auth)) return reply.code(403).send({ error: "forbidden" });
    if (!uuid.test(req.params.id)) return reply.code(404).send({ error: "not_found" });
    const [row] = await db.update(extractionRules).set({ revokedAt: new Date() }).where(and(eq(extractionRules.tenantId, req.params.tenantId), eq(extractionRules.id, req.params.id), isNull(extractionRules.revokedAt))).returning();
    return row ? { rule: row } : reply.code(404).send({ error: "not_found" });
  });

  app.get<{ Params: Params }>("/v1/tenants/:tenantId/extraction-rules", async (req, reply) => {
    if (!requireDispatcher(req.auth)) return reply.code(403).send({ error: "forbidden" });
    return { rules: await db.select().from(extractionRules).where(and(eq(extractionRules.tenantId, req.params.tenantId), isNull(extractionRules.revokedAt))).orderBy(desc(extractionRules.createdAt)) };
  });

  // Safe bulk actions: reject/ignore anything; accept only plain requests with no warnings and no money.
  app.post<{ Params: Params; Body: { ids?: string[]; action?: "accept" | "reject" } }>(root + "/bulk", async (req, reply) => {
    if (!canReview(req.auth)) return reply.code(403).send({ error: "forbidden" });
    const ids = req.body?.ids;
    const action = req.body?.action;
    if (!Array.isArray(ids) || !ids.length || ids.length > 100 || !ids.every((i) => typeof i === "string" && uuid.test(i)) || (action !== "accept" && action !== "reject")) return reply.code(400).send({ error: "invalid_bulk" });
    const results: { id: string; ok: boolean; reason?: string }[] = [];
    for (const id of ids) {
      const r = await load(req.params.tenantId, id);
      if (!r || r.status !== "pending_review") { results.push({ id, ok: false, reason: "not pending" }); continue; }
      if (action === "reject") {
        await db.update(extractedRecords).set({ status: "rejected", reviewedAt: new Date(), reviewedBy: req.auth!.clerkUserId, version: r.version + 1, updatedAt: new Date() }).where(eq(extractedRecords.id, r.id));
        await audit(r.tenantId, r.id, "record_rejected", req.auth!.clerkUserId, { bulk: true });
        results.push({ id, ok: true });
        continue;
      }
      const e = effective(r);
      const warnings = (r.data as { warnings?: string[] }).warnings ?? [];
      const money = [e.invoiceTotalCents, e.amountDueCents, e.estimateTotalCents].some((f) => f.value !== null) || (r.data as { paymentAmountCents?: unknown }).paymentAmountCents;
      if (!["work_order", "service_request", "scheduling"].includes(String(e.kind.value)) || warnings.length || money || r.revision > 1 || r.score < 40) { results.push({ id, ok: false, reason: "needs individual review" }); continue; }
      try { await accept(req.params.tenantId, r, req.auth!.clerkUserId, {}); results.push({ id, ok: true }); }
      catch (err) { results.push({ id, ok: false, reason: (err as Error).message }); }
    }
    return { results, succeeded: results.filter((r) => r.ok).length };
  });
}
