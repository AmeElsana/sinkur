import type { FastifyInstance } from "fastify";
import { eq, sql } from "drizzle-orm";
import { businessProfiles, tenants, type Db } from "@sinkur/db";
import { TEAM_SIZE_LABELS, TEAM_SIZES, TRADES, isTeamSize, isTradeId } from "@sinkur/domain";
import { requireAdmin, requireDispatcher } from "../../plugins/tenant-auth.js";
import { recordTimeline } from "../../lib/timeline.js";

type Params = { tenantId: string };
type ProfileBody = {
  businessName?: unknown;
  trades?: unknown;
  teamSize?: unknown;
  phone?: unknown;
  email?: unknown;
  serviceArea?: unknown;
  emailSetup?: unknown;
  completeOnboarding?: unknown;
};

const optional = (value: unknown, max: number) =>
  value === undefined || value === null || value === ""
    ? null
    : typeof value === "string" && value.trim().length <= max
      ? value.trim()
      : undefined;

export function validateProfile(body: ProfileBody) {
  const businessName = typeof body.businessName === "string" ? body.businessName.trim() : "";
  if (!businessName || businessName.length > 180) return { error: "Enter your business name (up to 180 characters)." } as const;
  if (!Array.isArray(body.trades) || !body.trades.length || body.trades.length > 15 || !body.trades.every(isTradeId))
    return { error: "Choose at least one trade." } as const;
  if (!isTeamSize(body.teamSize)) return { error: "Choose your team size." } as const;
  const phone = optional(body.phone, 40);
  const email = optional(body.email, 320);
  const serviceArea = optional(body.serviceArea, 240);
  if (phone === undefined || email === undefined || serviceArea === undefined) return { error: "Contact details are too long." } as const;
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: "Enter a valid business email or leave it blank." } as const;
  const emailSetup: string = body.emailSetup === "connect" ? "connect" : "later";
  const value: { businessName: string; trades: string[]; teamSize: string; phone: string | null; email: string | null; serviceArea: string | null; emailSetup: string } = {
      businessName,
      trades: [...new Set(body.trades as string[])],
      teamSize: body.teamSize,
      phone,
      email: email?.toLowerCase() ?? null,
      serviceArea,
      emailSetup,
  };
  return { value };
}

export async function registerBusinessProfile(app: FastifyInstance, db: Db) {
  const root = "/v1/tenants/:tenantId/profile";

  app.get<{ Params: Params }>(root, async (req, reply) => {
    if (!requireDispatcher(req.auth)) return reply.code(403).send({ error: "forbidden" });
    const [[profile], [tenant]] = await Promise.all([
      db.select().from(businessProfiles).where(eq(businessProfiles.tenantId, req.params.tenantId)),
      db.select({ completedAt: tenants.onboardingCompletedAt, name: tenants.name }).from(tenants).where(eq(tenants.id, req.params.tenantId)),
    ]);
    return {
      profile: profile ?? null,
      onboardingCompleted: Boolean(tenant?.completedAt),
      catalog: {
        trades: TRADES.map(({ id, label }) => ({ id, label })),
        teamSizes: TEAM_SIZES.map((id) => ({ id, label: TEAM_SIZE_LABELS[id] })),
      },
    };
  });

  app.put<{ Params: Params; Body: ProfileBody }>(root, async (req, reply) => {
    if (!requireAdmin(req.auth)) return reply.code(403).send({ error: "admin_required", message: "Only an owner or administrator can change the business profile." });
    const parsed = validateProfile(req.body ?? {});
    if ("error" in parsed) return reply.code(400).send({ error: "invalid_profile", message: parsed.error });
    const tenantId = req.params.tenantId;
    const complete = req.body?.completeOnboarding === true;
    const saved = await db.transaction(async (tx) => {
      const now = new Date();
      const [row] = await tx
        .insert(businessProfiles)
        .values({ tenantId, ...parsed.value, updatedAt: now })
        .onConflictDoUpdate({ target: businessProfiles.tenantId, set: { ...parsed.value, updatedAt: now } })
        .returning();
      if (complete) {
        await tx.update(tenants).set({ onboardingCompletedAt: sql`coalesce(${tenants.onboardingCompletedAt}, now())` }).where(eq(tenants.id, tenantId));
      }
      await recordTimeline(tx as unknown as Db, {
        tenantId,
        aggregateType: "tenant",
        aggregateId: tenantId,
        eventType: "business_profile_saved",
        actorSubject: req.auth!.clerkUserId,
        payload: { trades: parsed.value.trades, teamSize: parsed.value.teamSize, emailSetup: parsed.value.emailSetup },
      });
      return row!;
    });
    return { profile: saved, onboardingCompleted: complete || undefined };
  });
}
