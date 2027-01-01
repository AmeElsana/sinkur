import type { FastifyInstance } from "fastify";
import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { agreementOccurrences, agreements, appointments, businessProfiles, customers, documentTemplates, invoiceLines, invoiceNumbering, invoices, jobAssignments, jobs, properties, staffProfiles, tasks, type Availability, type Db, type TemplateContent } from "@sinkur/db";
import { TRADES, isTradeId, occurrences, validManualNumber, validSchedule } from "@sinkur/domain";
import { requireAdmin, requireDispatcher, requirePermission } from "../../plugins/tenant-auth.js";
const canSchedule = (a: Parameters<typeof requirePermission>[0]) => requirePermission(a, "schedule.manage", requireDispatcher);
const canFinalize = (a: Parameters<typeof requirePermission>[0]) => requirePermission(a, "billing.finalize", requireDispatcher);
import { recordTimeline } from "../../lib/timeline.js";
import { invoiceNumberFree, peekInvoiceNumber } from "../../lib/invoice-numbering.js";
import { proposalCheckForJob, proposalPolicy } from "../../lib/proposal-policy.js";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const day = /^\d{4}-\d{2}-\d{2}$/;
type T = { tenantId: string };
const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const list = (v: unknown, max = 20, len = 60) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string").map((x) => x.trim()).filter(Boolean).map((x) => x.slice(0, len)))].slice(0, max) : null);
const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;

export function validAvailability(v: unknown): Availability | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const out: Availability = {};
  for (const d of DAYS) {
    const x = (v as Record<string, unknown>)[d];
    if (x === undefined) continue;
    if (x === null) { out[d] = null; continue; }
    const r = x as { start?: unknown; end?: unknown };
    if (typeof r.start !== "string" || typeof r.end !== "string" || !hhmm.test(r.start) || !hhmm.test(r.end) || r.end <= r.start) return null;
    out[d] = { start: r.start, end: r.end };
  }
  return out;
}

export const DEFAULT_TEMPLATES: Record<"invoice" | "proposal", TemplateContent> = {
  invoice: { title: "Invoice", intro: "Thank you for your business.", terms: "Payment is due within 30 days of the invoice date.", footer: "" },
  proposal: { title: "Proposal", intro: "Thank you for the opportunity to quote this work.", terms: "This proposal is valid for 30 days. Work begins after written approval.", footer: "" },
};
export function validTemplateContent(v: unknown): TemplateContent | null {
  if (!v || typeof v !== "object") return null;
  const c = v as Record<string, unknown>;
  const title = str(c.title, 60);
  if (!title) return null;
  const text = (k: string, max: number) => (typeof c[k] === "string" ? (c[k] as string).slice(0, max) : "");
  const accent = typeof c.accent === "string" && /^#[0-9a-f]{6}$/i.test(c.accent) ? c.accent : undefined;
  return { title, intro: text("intro", 2000), terms: text("terms", 4000), footer: text("footer", 1000), showLineDates: c.showLineDates === true, ...(accent ? { accent } : {}) };
}

export async function registerWorkforce(app: FastifyInstance, db: Db) {
  const P = "/v1/tenants/:tenantId";

  // ---------- Invoice numbering ----------
  app.get<{ Params: T }>(P + "/invoice-numbering", async (req, reply) => {
    if (!requireDispatcher(req.auth)) return reply.code(403).send({ error: "forbidden" });
    const [cfg] = await db.select().from(invoiceNumbering).where(eq(invoiceNumbering.tenantId, req.params.tenantId));
    return { prefix: cfg?.prefix ?? "", nextNumber: cfg?.nextNumber ?? 1001, padding: cfg?.padding ?? 0, nextPreview: await peekInvoiceNumber(db, req.params.tenantId) };
  });
  app.put<{ Params: T; Body: { prefix?: unknown; nextNumber?: unknown; padding?: unknown } }>(P + "/invoice-numbering", async (req, reply) => {
    if (!requireAdmin(req.auth)) return reply.code(403).send({ error: "forbidden" });
    const b = req.body ?? {};
    const prefix = b.prefix === undefined ? undefined : typeof b.prefix === "string" && /^[A-Za-z0-9\-_/#]{0,12}$/.test(b.prefix) ? b.prefix : null;
    const nextNumber = b.nextNumber === undefined ? undefined : Number.isSafeInteger(b.nextNumber) && (b.nextNumber as number) > 0 && (b.nextNumber as number) < 1e12 ? (b.nextNumber as number) : null;
    const padding = b.padding === undefined ? undefined : Number.isInteger(b.padding) && (b.padding as number) >= 0 && (b.padding as number) <= 10 ? (b.padding as number) : null;
    if (prefix === null || nextNumber === null || padding === null) return reply.code(400).send({ error: "invalid_numbering" });
    const set = { ...(prefix !== undefined ? { prefix } : {}), ...(nextNumber !== undefined ? { nextNumber } : {}), ...(padding !== undefined ? { padding } : {}), updatedAt: new Date() };
    await db.transaction(async (tx) => {
      await tx.insert(invoiceNumbering).values({ tenantId: req.params.tenantId }).onConflictDoNothing();
      await tx.select().from(invoiceNumbering).where(eq(invoiceNumbering.tenantId, req.params.tenantId)).for("update");
      await tx.update(invoiceNumbering).set(set).where(eq(invoiceNumbering.tenantId, req.params.tenantId));
    });
    await recordTimeline(db, { tenantId: req.params.tenantId, aggregateType: "tenant", aggregateId: req.params.tenantId, eventType: "invoice_numbering_changed", actorSubject: req.auth!.clerkUserId, payload: set });
    return { ...(await db.select().from(invoiceNumbering).where(eq(invoiceNumbering.tenantId, req.params.tenantId)))[0], nextPreview: await peekInvoiceNumber(db, req.params.tenantId) };
  });

  // A person may type a number on a draft (for example to continue a paper book). It is kept on finalize.
  app.put<{ Params: T & { id: string }; Body: { number?: unknown } }>(P + "/invoices/:id/number", async (req, reply) => {
    if (!canFinalize(req.auth)) return reply.code(403).send({ error: "forbidden" });
    if (!uuid.test(req.params.id)) return reply.code(404).send({ error: "not_found" });
    const [inv] = await db.select().from(invoices).where(and(eq(invoices.tenantId, req.params.tenantId), eq(invoices.id, req.params.id)));
    if (!inv) return reply.code(404).send({ error: "not_found" });
    if (inv.status !== "draft") return reply.code(409).send({ error: "not_draft", message: "Finalized invoice numbers cannot be changed." });
    if (req.body?.number === null) { await db.update(invoices).set({ number: null, numberSource: null }).where(eq(invoices.id, inv.id)); return { number: null }; }
    const number = validManualNumber(req.body?.number);
    if (!number) return reply.code(400).send({ error: "invalid_number" });
    if (inv.number?.toLowerCase() !== number.toLowerCase() && !(await invoiceNumberFree(db, req.params.tenantId, number))) return reply.code(409).send({ error: "duplicate_number", message: `Invoice number ${number} is already used.` });
    try { await db.update(invoices).set({ number, numberSource: "manual" }).where(eq(invoices.id, inv.id)); }
    catch { return reply.code(409).send({ error: "duplicate_number", message: `Invoice number ${number} is already used.` }); }
    await recordTimeline(db, { tenantId: inv.tenantId, aggregateType: inv.jobId ? "job" : "customer", aggregateId: inv.jobId ?? inv.customerId, eventType: "invoice_number_set", actorSubject: req.auth!.clerkUserId, payload: { invoiceId: inv.id, number } });
    return { number };
  });

  // Preview for screen, print or download. Read-only: it never assigns a number.
  app.get<{ Params: T & { id: string }; Querystring: { templateId?: string } }>(P + "/invoices/:id/preview", async (req, reply) => {
    if (!requireDispatcher(req.auth)) return reply.code(403).send({ error: "forbidden" });
    if (!uuid.test(req.params.id)) return reply.code(404).send({ error: "not_found" });
    const { tenantId } = req.params;
    const [row] = await db.select({ invoice: invoices, customer: customers.name, email: customers.email }).from(invoices).innerJoin(customers, and(eq(customers.id, invoices.customerId), eq(customers.tenantId, tenantId))).where(and(eq(invoices.tenantId, tenantId), eq(invoices.id, req.params.id)));
    if (!row) return reply.code(404).send({ error: "not_found" });
    const lines = await db.select({ description: invoiceLines.description, amountCents: invoiceLines.amountCents }).from(invoiceLines).where(and(eq(invoiceLines.tenantId, tenantId), eq(invoiceLines.invoiceId, row.invoice.id))).orderBy(asc(invoiceLines.createdAt));
    const template = await templateFor(tenantId, "invoice", req.query.templateId ?? row.invoice.templateId ?? undefined);
    const check = row.invoice.jobId ? await proposalCheckForJob(db, tenantId, row.invoice.jobId) : null;
    return {
      invoice: { id: row.invoice.id, status: row.invoice.status, number: row.invoice.number, numberLabel: row.invoice.number ?? "Assigned when finalized", issuedAt: row.invoice.issuedAt, dueDate: row.invoice.dueDate, currency: row.invoice.currency },
      customer: { name: row.customer, email: row.email }, lines, totalCents: lines.reduce((s, l) => s + l.amountCents, 0), template, proposal: check,
    };
  });

  // ---------- Proposal threshold (a business policy, never hard-coded) ----------
  app.get<{ Params: T }>(P + "/proposal-policy", async (req, reply) => {
    if (!requireDispatcher(req.auth)) return reply.code(403).send({ error: "forbidden" });
    return proposalPolicy(db, req.params.tenantId);
  });
  app.put<{ Params: T; Body: { thresholdCents?: unknown; mode?: unknown } }>(P + "/proposal-policy", async (req, reply) => {
    if (!requireAdmin(req.auth)) return reply.code(403).send({ error: "forbidden" });
    const t = req.body?.thresholdCents;
    const mode = req.body?.mode;
    if (!["off", "warn", "require"].includes(mode as string) || !(t === null || (Number.isInteger(t) && (t as number) >= 0 && (t as number) <= 100_000_000))) return reply.code(400).send({ error: "invalid_policy" });
    const rows = await db.update(businessProfiles).set({ proposalThresholdCents: t as number | null, proposalThresholdMode: mode as string, updatedAt: new Date() }).where(eq(businessProfiles.tenantId, req.params.tenantId)).returning();
    if (!rows.length) return reply.code(409).send({ error: "profile_required", message: "Save the business profile first." });
    await recordTimeline(db, { tenantId: req.params.tenantId, aggregateType: "tenant", aggregateId: req.params.tenantId, eventType: "proposal_policy_changed", actorSubject: req.auth!.clerkUserId, payload: { thresholdCents: t, mode } });
    return proposalPolicy(db, req.params.tenantId);
  });
  app.get<{ Params: T & { jobId: string } }>(P + "/jobs/:jobId/proposal-check", async (req, reply) => {
    if (!requireDispatcher(req.auth)) return reply.code(403).send({ error: "forbidden" });
    if (!uuid.test(req.params.jobId)) return reply.code(404).send({ error: "not_found" });
    const [j] = await db.select({ id: jobs.id }).from(jobs).where(and(eq(jobs.tenantId, req.params.tenantId), eq(jobs.id, req.params.jobId)));
    if (!j) return reply.code(404).send({ error: "not_found" });
    return proposalCheckForJob(db, req.params.tenantId, j.id);
  });

  // ---------- Invoice and proposal templates ----------
  async function templateFor(tenantId: string, kind: "invoice" | "proposal", id?: string) {
    if (id && uuid.test(id)) { const [t] = await db.select().from(documentTemplates).where(and(eq(documentTemplates.tenantId, tenantId), eq(documentTemplates.id, id), eq(documentTemplates.kind, kind))); if (t) return t; }
    const [d] = await db.select().from(documentTemplates).where(and(eq(documentTemplates.tenantId, tenantId), eq(documentTemplates.kind, kind), eq(documentTemplates.isDefault, true)));
    return d ?? { id: null, kind, name: "Standard", content: DEFAULT_TEMPLATES[kind], isDefault: true, version: 0 };
  }
  app.get<{ Params: T; Querystring: { kind?: string } }>(P + "/templates", async (req, reply) => {
    if (!requireDispatcher(req.auth)) return reply.code(403).send({ error: "forbidden" });
    const kinds = req.query.kind === "invoice" || req.query.kind === "proposal" ? [req.query.kind] : ["invoice", "proposal"];
    const rows = await db.select().from(documentTemplates).where(and(eq(documentTemplates.tenantId, req.params.tenantId), inArray(documentTemplates.kind, kinds))).orderBy(asc(documentTemplates.kind), desc(documentTemplates.isDefault), asc(documentTemplates.name));
    return { items: rows, defaults: DEFAULT_TEMPLATES };
  });
  app.post<{ Params: T; Body: { kind?: unknown; name?: unknown; content?: unknown; isDefault?: unknown } }>(P + "/templates", async (req, reply) => {
    if (!requireAdmin(req.auth)) return reply.code(403).send({ error: "forbidden" });
    const kind = req.body?.kind === "invoice" || req.body?.kind === "proposal" ? req.body.kind : null;
    const name = str(req.body?.name, 80);
    const content = validTemplateContent(req.body?.content ?? (kind ? DEFAULT_TEMPLATES[kind] : null));
    if (!kind || !name || !content) return reply.code(400).send({ error: "invalid_template" });
    const row = await db.transaction(async (tx) => {
      if (req.body?.isDefault === true) await tx.update(documentTemplates).set({ isDefault: false }).where(and(eq(documentTemplates.tenantId, req.params.tenantId), eq(documentTemplates.kind, kind)));
      return (await tx.insert(documentTemplates).values({ tenantId: req.params.tenantId, kind, name, content, isDefault: req.body?.isDefault === true }).returning())[0];
    });
    return reply.code(201).send({ template: row });
  });
  app.patch<{ Params: T & { id: string }; Body: { version?: number; name?: unknown; content?: unknown; isDefault?: unknown } }>(P + "/templates/:id", async (req, reply) => {
    if (!requireAdmin(req.auth)) return reply.code(403).send({ error: "forbidden" });
    if (!uuid.test(req.params.id)) return reply.code(404).send({ error: "not_found" });
    const [t] = await db.select().from(documentTemplates).where(and(eq(documentTemplates.tenantId, req.params.tenantId), eq(documentTemplates.id, req.params.id)));
    if (!t) return reply.code(404).send({ error: "not_found" });
    const set: Record<string, unknown> = { version: t.version + 1, updatedAt: new Date() };
    if (req.body?.name !== undefined) { const n = str(req.body.name, 80); if (!n) return reply.code(400).send({ error: "invalid_name" }); set.name = n; }
    if (req.body?.content !== undefined) { const c = validTemplateContent(req.body.content); if (!c) return reply.code(400).send({ error: "invalid_content" }); set.content = c; }
    if (req.body?.isDefault === true) set.isDefault = true;
    const row = await db.transaction(async (tx) => {
      if (set.isDefault) await tx.update(documentTemplates).set({ isDefault: false }).where(and(eq(documentTemplates.tenantId, t.tenantId), eq(documentTemplates.kind, t.kind), ne(documentTemplates.id, t.id)));
      return (await tx.update(documentTemplates).set(set).where(and(eq(documentTemplates.id, t.id), eq(documentTemplates.version, typeof req.body?.version === "number" ? req.body.version : -1))).returning())[0];
    });
    return row ? { template: row } : reply.code(409).send({ error: "version_conflict" });
  });

  // ---------- Directory of employees and subcontractors ----------
  const keyOf = (s: { id: string; clerkUserId: string | null }) => s.clerkUserId ?? `staff:${s.id}`;
  function validProfile(b: Record<string, unknown>, partial: boolean): { ok: true; value: Record<string, unknown> } | { ok: false; error: string } {
    const v: Record<string, unknown> = {};
    if (!partial || b.kind !== undefined) { if (b.kind !== "employee" && b.kind !== "subcontractor") return { ok: false, error: "invalid_kind" }; v.kind = b.kind; }
    if (!partial || b.name !== undefined) { const n = str(b.name, 120); if (!n) return { ok: false, error: "name_required" }; v.name = n; }
    for (const [k, max] of [["company", 120], ["phone", 40], ["notes", 2000]] as const) if (b[k] !== undefined) v[k] = b[k] === null ? null : str(b[k], max);
    if (b.email !== undefined) { if (b.email !== null && (typeof b.email !== "string" || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(b.email))) return { ok: false, error: "invalid_email" }; v.email = b.email === null ? null : (b.email as string).toLowerCase(); }
    if (b.clerkUserId !== undefined) v.clerkUserId = b.clerkUserId === null ? null : str(b.clerkUserId, 120);
    if (b.trades !== undefined) { const t = list(b.trades); if (!t || !t.every(isTradeId)) return { ok: false, error: "invalid_trades" }; v.trades = t; }
    for (const k of ["specialties", "serviceAreas"] as const) if (b[k] !== undefined) { const l = list(b[k], 40); if (!l) return { ok: false, error: "invalid_" + k }; v[k] = l; }
    if (b.availability !== undefined) { const a = validAvailability(b.availability); if (!a) return { ok: false, error: "invalid_availability" }; v.availability = a; }
    if (b.active !== undefined) { if (typeof b.active !== "boolean") return { ok: false, error: "invalid_active" }; v.active = b.active; }
    return { ok: true, value: v };
  }
  app.get<{ Params: T; Querystring: { kind?: string; trade?: string; area?: string; active?: string } }>(P + "/directory", async (req, reply) => {
    if (!requireDispatcher(req.auth)) return reply.code(403).send({ error: "forbidden" });
    const q = req.query;
    const rows = await db.select().from(staffProfiles).where(and(eq(staffProfiles.tenantId, req.params.tenantId),
      q.kind === "employee" || q.kind === "subcontractor" ? eq(staffProfiles.kind, q.kind) : undefined,
      q.active === "all" ? undefined : eq(staffProfiles.active, true),
      q.trade && isTradeId(q.trade) ? sql`${staffProfiles.trades} ? ${q.trade}` : undefined)).orderBy(asc(staffProfiles.name));
    const area = q.area?.trim().toLowerCase();
    const filtered = area ? rows.filter((r) => r.serviceAreas.some((a) => area.startsWith(a.toLowerCase()) || a.toLowerCase() === area)) : rows;
    const keys = filtered.map(keyOf);
    const upcoming = keys.length ? await db.select({ key: appointments.technicianClerkUserId, n: sql<number>`count(*)::int` }).from(appointments).where(and(eq(appointments.tenantId, req.params.tenantId), inArray(appointments.technicianClerkUserId, keys), ne(appointments.status, "canceled"), sql`${appointments.startsAt} >= now()`)).groupBy(appointments.technicianClerkUserId) : [];
    const by = new Map(upcoming.map((u) => [u.key, u.n]));
    return { items: filtered.map((r) => ({ ...r, assignmentKey: keyOf(r), upcomingAppointments: by.get(keyOf(r)) ?? 0 })) };
  });
  app.post<{ Params: T; Body: Record<string, unknown> }>(P + "/directory", async (req, reply) => {
    if (!requireAdmin(req.auth)) return reply.code(403).send({ error: "forbidden" });
    const v = validProfile(req.body ?? {}, false);
    if (!v.ok) return reply.code(400).send({ error: v.error });
    try {
      const [row] = await db.insert(staffProfiles).values({ ...(v.value as { kind: string; name: string }), tenantId: req.params.tenantId }).returning();
      return reply.code(201).send({ profile: { ...row, assignmentKey: keyOf(row!) } });
    } catch { return reply.code(409).send({ error: "login_already_linked" }); }
  });
  app.patch<{ Params: T & { id: string }; Body: Record<string, unknown> }>(P + "/directory/:id", async (req, reply) => {
    if (!requireAdmin(req.auth)) return reply.code(403).send({ error: "forbidden" });
    if (!uuid.test(req.params.id)) return reply.code(404).send({ error: "not_found" });
    const v = validProfile(req.body ?? {}, true);
    if (!v.ok) return reply.code(400).send({ error: v.error });
    try {
      const [row] = await db.update(staffProfiles).set({ ...v.value, updatedAt: new Date() }).where(and(eq(staffProfiles.tenantId, req.params.tenantId), eq(staffProfiles.id, req.params.id))).returning();
      return row ? { profile: { ...row, assignmentKey: keyOf(row) } } : reply.code(404).send({ error: "not_found" });
    } catch { return reply.code(409).send({ error: "login_already_linked" }); }
  });
  app.get<{ Params: T & { id: string } }>(P + "/directory/:id", async (req, reply) => {
    if (!requireDispatcher(req.auth)) return reply.code(403).send({ error: "forbidden" });
    if (!uuid.test(req.params.id)) return reply.code(404).send({ error: "not_found" });
    const { tenantId } = req.params;
    const [p] = await db.select().from(staffProfiles).where(and(eq(staffProfiles.tenantId, tenantId), eq(staffProfiles.id, req.params.id)));
    if (!p) return reply.code(404).send({ error: "not_found" });
    const key = keyOf(p);
    const [appts, legacy] = await Promise.all([
      db.select({ id: appointments.id, jobId: appointments.jobId, startsAt: appointments.startsAt, endsAt: appointments.endsAt, kind: appointments.kind, status: appointments.status, customer: customers.name, jobRef: jobs.legacyWorkOrderRef })
        .from(appointments).innerJoin(jobs, and(eq(jobs.id, appointments.jobId), eq(jobs.tenantId, tenantId))).innerJoin(customers, and(eq(customers.id, jobs.customerId), eq(customers.tenantId, tenantId)))
        .where(and(eq(appointments.tenantId, tenantId), eq(appointments.technicianClerkUserId, key))).orderBy(desc(appointments.startsAt)).limit(200),
      db.select({ jobId: jobAssignments.jobId, at: jobAssignments.scheduledAt, active: jobAssignments.active, customer: customers.name, jobRef: jobs.legacyWorkOrderRef, status: jobs.status })
        .from(jobAssignments).innerJoin(jobs, and(eq(jobs.id, jobAssignments.jobId), eq(jobs.tenantId, tenantId))).innerJoin(customers, and(eq(customers.id, jobs.customerId), eq(customers.tenantId, tenantId)))
        .where(and(eq(jobAssignments.tenantId, tenantId), eq(jobAssignments.technicianClerkUserId, key))).orderBy(desc(jobAssignments.createdAt)).limit(200),
    ]);
    return { profile: { ...p, assignmentKey: key }, appointments: appts, dispatchAssignments: legacy };
  });

  // Ranked suggestions for a job: trade match, service area, availability on the day and current load. Advisory only.
  app.get<{ Params: T & { jobId: string }; Querystring: { date?: string } }>(P + "/jobs/:jobId/crew-suggestions", async (req, reply) => {
    if (!requireDispatcher(req.auth)) return reply.code(403).send({ error: "forbidden" });
    if (!uuid.test(req.params.jobId)) return reply.code(404).send({ error: "not_found" });
    const { tenantId } = req.params;
    const [j] = await db.select({ id: jobs.id, description: jobs.legacyDescription, postal: properties.postal, city: properties.city }).from(jobs).leftJoin(properties, and(eq(properties.id, jobs.propertyId), eq(properties.tenantId, tenantId))).where(and(eq(jobs.tenantId, tenantId), eq(jobs.id, req.params.jobId)));
    if (!j) return reply.code(404).send({ error: "not_found" });
    const date = req.query.date && day.test(req.query.date) ? req.query.date : new Date().toISOString().slice(0, 10);
    const weekday = DAYS[(new Date(date + "T12:00:00Z").getUTCDay() + 6) % 7]!;
    const text = (j.description ?? "").toLowerCase();
    const jobTrades = TRADES.filter((t) => t.keywords.some((k) => text.includes(k))).map((t) => t.id as string);
    const people = await db.select().from(staffProfiles).where(and(eq(staffProfiles.tenantId, tenantId), eq(staffProfiles.active, true)));
    const keys = people.map(keyOf);
    const load = keys.length ? await db.select({ key: appointments.technicianClerkUserId, n: sql<number>`count(*)::int` }).from(appointments).where(and(eq(appointments.tenantId, tenantId), inArray(appointments.technicianClerkUserId, keys), ne(appointments.status, "canceled"), sql`${appointments.startsAt}::date = ${date}::date`)).groupBy(appointments.technicianClerkUserId) : [];
    const loadBy = new Map(load.map((l) => [l.key, l.n]));
    const where = [j.postal, j.city].filter(Boolean).map((x) => x!.toLowerCase());
    return {
      jobTrades, date,
      items: people.map((p) => {
        const reasons: string[] = [];
        let score = 0;
        const tradeHit = p.trades.filter((t) => jobTrades.includes(t));
        if (tradeHit.length) { score += 40; reasons.push(`Trade: ${tradeHit.join(", ")}`); }
        if (p.specialties.some((s) => text.includes(s.toLowerCase()))) { score += 20; reasons.push("Specialty matches the scope"); }
        if (where.length && p.serviceAreas.some((a) => where.some((w) => w.startsWith(a.toLowerCase()) || w === a.toLowerCase()))) { score += 20; reasons.push("Covers this area"); }
        const hours = p.availability[weekday];
        if (hours) { score += 15; reasons.push(`Available ${hours.start}–${hours.end}`); } else if (hours === null) { score -= 30; reasons.push("Not available that day"); }
        const n = loadBy.get(keyOf(p)) ?? 0;
        score -= n * 5;
        if (n) reasons.push(`${n} other ${n === 1 ? "appointment" : "appointments"} that day`);
        return { id: p.id, name: p.name, kind: p.kind, assignmentKey: keyOf(p), score, reasons };
      }).sort((a, b) => b.score - a.score),
    };
  });

  // ---------- Recurring agreements: service and billing on separate schedules ----------
  function validAgreement(b: Record<string, unknown>, partial: boolean): { ok: true; value: Record<string, unknown> } | { ok: false; error: string } {
    const v: Record<string, unknown> = {};
    if (!partial || b.customerId !== undefined) { if (typeof b.customerId !== "string" || !uuid.test(b.customerId)) return { ok: false, error: "invalid_customerId" }; v.customerId = b.customerId; }
    if (b.propertyId !== undefined) { if (b.propertyId !== null && (typeof b.propertyId !== "string" || !uuid.test(b.propertyId))) return { ok: false, error: "invalid_propertyId" }; v.propertyId = b.propertyId; }
    if (!partial || b.name !== undefined) { const n = str(b.name, 160); if (!n) return { ok: false, error: "name_required" }; v.name = n; }
    if (b.scope !== undefined) v.scope = b.scope === null ? null : str(b.scope, 4000);
    if (!partial || b.startsOn !== undefined) { if (typeof b.startsOn !== "string" || !day.test(b.startsOn)) return { ok: false, error: "invalid_startsOn" }; v.startsOn = b.startsOn; }
    if (b.endsOn !== undefined) { if (b.endsOn !== null && (typeof b.endsOn !== "string" || !day.test(b.endsOn))) return { ok: false, error: "invalid_endsOn" }; v.endsOn = b.endsOn; }
    for (const k of ["serviceSchedule", "billingSchedule"] as const) if (!partial || b[k] !== undefined) { const s = validSchedule(b[k]); if (!s) return { ok: false, error: "invalid_" + k }; v[k] = s; }
    if (b.billingAmountCents !== undefined) { if (!Number.isInteger(b.billingAmountCents) || (b.billingAmountCents as number) < 0 || (b.billingAmountCents as number) > 100_000_000) return { ok: false, error: "invalid_billingAmountCents" }; v.billingAmountCents = b.billingAmountCents; }
    if (b.status !== undefined) { if (!["active", "paused", "ended"].includes(b.status as string)) return { ok: false, error: "invalid_status" }; v.status = b.status; }
    if (v.startsOn && v.endsOn && (v.endsOn as string) < (v.startsOn as string)) return { ok: false, error: "ends_before_start" };
    return { ok: true, value: v };
  }
  const agreementView = (a: typeof agreements.$inferSelect, from: string, to: string) => ({
    ...a,
    upcomingService: a.status === "active" ? occurrences(a.serviceSchedule, { from, to }, a, 12) : [],
    upcomingBilling: a.status === "active" ? occurrences(a.billingSchedule, { from, to }, a, 12) : [],
  });
  app.get<{ Params: T }>(P + "/agreements", async (req, reply) => {
    if (!requireDispatcher(req.auth)) return reply.code(403).send({ error: "forbidden" });
    const rows = await db.select({ a: agreements, customer: customers.name }).from(agreements).innerJoin(customers, and(eq(customers.id, agreements.customerId), eq(customers.tenantId, req.params.tenantId))).where(eq(agreements.tenantId, req.params.tenantId)).orderBy(asc(agreements.status), asc(agreements.name));
    const today = new Date().toISOString().slice(0, 10);
    const horizon = new Date(Date.now() + 120 * 86400_000).toISOString().slice(0, 10);
    return { items: rows.map((r) => ({ ...agreementView(r.a, today, horizon), customer: r.customer })) };
  });
  app.post<{ Params: T; Body: Record<string, unknown> }>(P + "/agreements", async (req, reply) => {
    if (!canSchedule(req.auth)) return reply.code(403).send({ error: "forbidden" });
    const v = validAgreement(req.body ?? {}, false);
    if (!v.ok) return reply.code(400).send({ error: v.error });
    const [c] = await db.select({ id: customers.id }).from(customers).where(and(eq(customers.tenantId, req.params.tenantId), eq(customers.id, v.value.customerId as string)));
    if (!c) return reply.code(404).send({ error: "customer_not_found" });
    if (v.value.propertyId) { const [p] = await db.select({ id: properties.id }).from(properties).where(and(eq(properties.tenantId, req.params.tenantId), eq(properties.id, v.value.propertyId as string), eq(properties.customerId, c.id))); if (!p) return reply.code(404).send({ error: "property_not_found" }); }
    const [row] = await db.insert(agreements).values({ ...(v.value as typeof agreements.$inferInsert), tenantId: req.params.tenantId, createdBy: req.auth!.clerkUserId }).returning();
    await recordTimeline(db, { tenantId: row!.tenantId, aggregateType: "customer", aggregateId: row!.customerId, eventType: "agreement_created", actorSubject: req.auth!.clerkUserId, payload: { agreementId: row!.id, name: row!.name } });
    return reply.code(201).send({ agreement: row });
  });
  app.patch<{ Params: T & { id: string }; Body: Record<string, unknown> & { version?: number } }>(P + "/agreements/:id", async (req, reply) => {
    if (!canSchedule(req.auth)) return reply.code(403).send({ error: "forbidden" });
    if (!uuid.test(req.params.id)) return reply.code(404).send({ error: "not_found" });
    const { version, ...rest } = req.body ?? {};
    if ("customerId" in rest) return reply.code(400).send({ error: "customer_immutable" });
    const v = validAgreement(rest, true);
    if (!v.ok) return reply.code(400).send({ error: v.error });
    const [a] = await db.select().from(agreements).where(and(eq(agreements.tenantId, req.params.tenantId), eq(agreements.id, req.params.id)));
    if (!a) return reply.code(404).send({ error: "not_found" });
    const startsOn = (v.value.startsOn as string | undefined) ?? a.startsOn, endsOn = v.value.endsOn === undefined ? a.endsOn : (v.value.endsOn as string | null);
    if (endsOn && endsOn < startsOn) return reply.code(400).send({ error: "ends_before_start" });
    const [row] = await db.update(agreements).set({ ...v.value, version: a.version + 1, updatedAt: new Date() }).where(and(eq(agreements.id, a.id), eq(agreements.version, typeof version === "number" ? version : -1))).returning();
    if (!row) return reply.code(409).send({ error: "version_conflict" });
    return { agreement: row };
  });
  app.get<{ Params: T & { id: string } }>(P + "/agreements/:id", async (req, reply) => {
    if (!requireDispatcher(req.auth)) return reply.code(403).send({ error: "forbidden" });
    if (!uuid.test(req.params.id)) return reply.code(404).send({ error: "not_found" });
    const [r] = await db.select({ a: agreements, customer: customers.name }).from(agreements).innerJoin(customers, and(eq(customers.id, agreements.customerId), eq(customers.tenantId, req.params.tenantId))).where(and(eq(agreements.tenantId, req.params.tenantId), eq(agreements.id, req.params.id)));
    if (!r) return reply.code(404).send({ error: "not_found" });
    const history = await db.select().from(agreementOccurrences).where(eq(agreementOccurrences.agreementId, r.a.id)).orderBy(desc(agreementOccurrences.dueOn)).limit(200);
    const today = new Date().toISOString().slice(0, 10);
    return { agreement: { ...agreementView(r.a, today, new Date(Date.now() + 365 * 86400_000).toISOString().slice(0, 10)), customer: r.customer }, history };
  });

  /**
   * Explicit generation (a person presses a button, nothing runs on its own): for each active agreement, every service
   * occurrence due on or before `through` becomes an unscheduled job, and every billing occurrence becomes a draft
   * invoice. Occurrences are recorded uniquely, so running it twice creates nothing new. Drafts never get a number
   * and are never sent.
   */
  app.post<{ Params: T; Body: { through?: string; agreementId?: string; dryRun?: boolean } }>(P + "/agreements/generate", async (req, reply) => {
    if (!canSchedule(req.auth)) return reply.code(403).send({ error: "forbidden" });
    const { tenantId } = req.params;
    const through = req.body?.through && day.test(req.body.through) ? req.body.through : new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10);
    if (Date.parse(through) - Date.now() > 400 * 86400_000) return reply.code(400).send({ error: "too_far_ahead" });
    const rows = await db.select().from(agreements).where(and(eq(agreements.tenantId, tenantId), eq(agreements.status, "active"), req.body?.agreementId && uuid.test(req.body.agreementId) ? eq(agreements.id, req.body.agreementId) : undefined));
    const created: { agreementId: string; kind: "service" | "billing"; dueOn: string; jobId?: string; invoiceId?: string }[] = [];
    for (const a of rows) {
      const window = { from: a.startsOn, to: through };
      const done = new Set((await db.select({ kind: agreementOccurrences.kind, dueOn: agreementOccurrences.dueOn }).from(agreementOccurrences).where(eq(agreementOccurrences.agreementId, a.id))).map((o) => `${o.kind}:${o.dueOn}`));
      for (const kind of ["service", "billing"] as const) {
        const dates = occurrences(kind === "service" ? a.serviceSchedule : a.billingSchedule, window, a).filter((d) => !done.has(`${kind}:${d}`));
        for (const dueOn of dates) {
          if (req.body?.dryRun) { created.push({ agreementId: a.id, kind, dueOn }); continue; }
          await db.transaction(async (tx) => {
            const [occ] = await tx.insert(agreementOccurrences).values({ tenantId, agreementId: a.id, kind, dueOn, createdBy: req.auth!.clerkUserId }).onConflictDoNothing().returning();
            if (!occ) return;
            if (kind === "service") {
              const [j] = await tx.insert(jobs).values({ tenantId, customerId: a.customerId, propertyId: a.propertyId, status: "unscheduled", type: "maintenance", requestedCompletionDate: dueOn, legacyDescription: `${a.name}${a.scope ? ` — ${a.scope}` : ""}`.slice(0, 2000) }).returning({ id: jobs.id });
              await tx.update(agreementOccurrences).set({ jobId: j!.id }).where(eq(agreementOccurrences.id, occ.id));
              await tx.insert(tasks).values({ tenantId, jobId: j!.id, propertyId: a.propertyId, title: `Schedule ${a.name} (due ${dueOn})`, dueOn, source: "system", sourceKey: `agreement:${a.id}:service:${dueOn}:schedule`, createdBy: req.auth!.clerkUserId }).onConflictDoNothing();
              await recordTimeline(tx as unknown as Db, { tenantId, aggregateType: "job", aggregateId: j!.id, eventType: "job_created", actorSubject: req.auth!.clerkUserId, payload: { source: "agreement", agreementId: a.id, dueOn } });
              created.push({ agreementId: a.id, kind, dueOn, jobId: j!.id });
            } else {
              const [inv] = await tx.insert(invoices).values({ tenantId, customerId: a.customerId, agreementId: a.id, status: "draft", dueDate: dueOn }).returning({ id: invoices.id });
              await tx.insert(invoiceLines).values({ tenantId, invoiceId: inv!.id, description: `${a.name} — billing period starting ${dueOn}`, amountCents: a.billingAmountCents });
              await tx.update(agreementOccurrences).set({ invoiceId: inv!.id }).where(eq(agreementOccurrences.id, occ.id));
              await recordTimeline(tx as unknown as Db, { tenantId, aggregateType: "customer", aggregateId: a.customerId, eventType: "invoice_draft_created", actorSubject: req.auth!.clerkUserId, payload: { source: "agreement", agreementId: a.id, invoiceId: inv!.id, dueOn } });
              created.push({ agreementId: a.id, kind, dueOn, invoiceId: inv!.id });
            }
          });
        }
      }
    }
    return { through, dryRun: Boolean(req.body?.dryRun), created };
  });
}
