import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { and, count, eq, isNull, ne, sql } from "drizzle-orm";
import { authSessions, localUsers, staffMemberships, type Db } from "@sinkur/db";
import { PRESET_BASE_ROLE, PRESET_LABELS, PERMISSIONS, ROLE_PRESETS, effectivePermissions, isRolePreset, validOverrides, type RolePreset } from "@sinkur/domain";
import { authMode, createSession, hashPassword, LOCK_MINUTES, localSubject, MAX_FAILED, passwordProblem, sha256, verifyPassword } from "../../lib/local-auth.js";
import { isLocalRequest, lanSettings } from "../../lib/lan.js";
import { activeAccounts, currentStatus } from "../../lib/license.js";
import { seatAvailable } from "@sinkur/domain";

/** Licensing limits adding accounts, never using existing ones. */
async function seatProblem(db: Db, tenantId: string) {
  const status = await currentStatus(db, tenantId);
  if (seatAvailable(status, await activeAccounts(db, tenantId))) return null;
  return status.seats === 0 ? `${status.message}` : `All ${status.seats} seats are in use. Turn off an account or add seats to the license.`;
}

type TP = { tenantId: string };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const publicUser = (u: typeof localUsers.$inferSelect) => ({
  id: u.id,
  email: u.email,
  displayName: u.displayName,
  rolePreset: u.rolePreset,
  roleLabel: isRolePreset(u.rolePreset) ? PRESET_LABELS[u.rolePreset] : u.rolePreset,
  permissionOverrides: u.permissionOverrides,
  permissions: isRolePreset(u.rolePreset) ? effectivePermissions(u.rolePreset, u.permissionOverrides) : [],
  active: u.active,
  mustChangePassword: u.mustChangePassword,
  lockedUntil: u.lockedUntil,
  lastLoginAt: u.lastLoginAt,
  createdAt: u.createdAt,
});

const canManageUsers = (req: FastifyRequest) => Boolean(req.auth?.permissions?.includes("users.manage") || (!req.auth?.permissions && req.auth?.role === "admin"));
const sessionToken = (req: FastifyRequest) => {
  const h = req.headers["x-sinkur-session"];
  return typeof h === "string" ? h : undefined;
};

async function syncMembership(db: Db, tenantId: string, userId: string, preset: RolePreset) {
  await db
    .insert(staffMemberships)
    .values({ tenantId, clerkUserId: localSubject(userId), role: PRESET_BASE_ROLE[preset] })
    .onConflictDoUpdate({ target: [staffMemberships.tenantId, staffMemberships.clerkUserId], set: { role: PRESET_BASE_ROLE[preset] } });
}

async function activeOwners(db: Db, tenantId: string, exceptId?: string) {
  const [r] = await db
    .select({ n: count() })
    .from(localUsers)
    .where(and(eq(localUsers.tenantId, tenantId), eq(localUsers.rolePreset, "owner"), eq(localUsers.active, true), exceptId ? ne(localUsers.id, exceptId) : undefined));
  return Number(r?.n ?? 0);
}

export async function registerAccounts(app: FastifyInstance, db: Db) {
  /** What the sign-in screen needs: whether accounts exist yet and whether this is a LAN request. */
  app.get<{ Params: TP }>("/v1/tenants/:tenantId/auth/status", async (req) => {
    const [r] = await db.select({ n: count() }).from(localUsers).where(eq(localUsers.tenantId, req.params.tenantId));
    const lan = await lanSettings(db, req.params.tenantId);
    return { mode: authMode(), hasUsers: Number(r?.n ?? 0) > 0, lanEnabled: lan.enabled, roles: ROLE_PRESETS.map((id) => ({ id, label: PRESET_LABELS[id] })), permissions: PERMISSIONS };
  });

  /** Creates the first owner account. Only possible while the tenant has no accounts, and only from this computer. */
  app.post<{ Params: TP; Body: { email?: string; displayName?: string; password?: string } }>("/v1/tenants/:tenantId/auth/bootstrap", async (req, reply) => {
    const { tenantId } = req.params;
    if (!isLocalRequest(req)) return reply.code(403).send({ error: "local_only", message: "Create the first account on the computer where Sinkur is installed." });
    const email = String(req.body?.email ?? "").trim().toLowerCase();
    const displayName = String(req.body?.displayName ?? "").trim();
    if (!EMAIL.test(email)) return reply.code(400).send({ error: "invalid_email", message: "Enter a valid email address." });
    if (!displayName || displayName.length > 120) return reply.code(400).send({ error: "invalid_name", message: "Enter your name." });
    const problem = passwordProblem(req.body?.password);
    if (problem) return reply.code(400).send({ error: "weak_password", message: problem });
    const passwordHash = await hashPassword(String(req.body!.password));
    const created = await db.transaction(async (tx) => {
      // Serialize bootstraps for this tenant so two at once cannot both create an owner.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"bootstrap:" + tenantId}))`);
      const [r] = await tx.select({ n: count() }).from(localUsers).where(eq(localUsers.tenantId, tenantId));
      if (Number(r?.n ?? 0) > 0) return null;
      const [u] = await tx.insert(localUsers).values({ tenantId, email, displayName, passwordHash, rolePreset: "owner", lastLoginAt: new Date() }).returning();
      return u!;
    });
    if (!created) return reply.code(409).send({ error: "already_set_up", message: "An owner account already exists. Sign in instead." });
    await syncMembership(db, tenantId, created.id, "owner");
    const session = await createSession(db, tenantId, created.id, req.headers["user-agent"]);
    return reply.code(201).send({ user: publicUser(created), ...session });
  });

  app.post<{ Params: TP; Body: { email?: string; password?: string } }>("/v1/tenants/:tenantId/auth/login", async (req, reply) => {
    const { tenantId } = req.params;
    const lan = await lanSettings(db, tenantId);
    if (!isLocalRequest(req) && !lan.enabled) return reply.code(403).send({ error: "lan_disabled", message: "Network access is turned off. Sign in on the computer where Sinkur is installed." });
    const email = String(req.body?.email ?? "").trim().toLowerCase();
    const password = String(req.body?.password ?? "");
    const fail = () => reply.code(401).send({ error: "invalid_credentials", message: "That email and password do not match." });
    const [u] = await db.select().from(localUsers).where(and(eq(localUsers.tenantId, tenantId), sql`lower(${localUsers.email}) = ${email}`)).limit(1);
    if (!u) {
      await hashPassword(password || "x"); // similar timing whether or not the account exists
      return fail();
    }
    if (u.lockedUntil && u.lockedUntil > new Date()) return reply.code(423).send({ error: "locked", message: `Too many attempts. Try again after ${u.lockedUntil.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}.` });
    const ok = await verifyPassword(password, u.passwordHash);
    if (!ok) {
      const attempts = u.failedAttempts + 1;
      await db
        .update(localUsers)
        .set({ failedAttempts: attempts >= MAX_FAILED ? 0 : attempts, lockedUntil: attempts >= MAX_FAILED ? new Date(Date.now() + LOCK_MINUTES * 60_000) : u.lockedUntil })
        .where(eq(localUsers.id, u.id));
      return fail();
    }
    if (!u.active) return reply.code(403).send({ error: "account_disabled", message: "This account has been turned off. Ask the owner to turn it back on." });
    await db.update(localUsers).set({ failedAttempts: 0, lockedUntil: null, lastLoginAt: new Date() }).where(eq(localUsers.id, u.id));
    const session = await createSession(db, tenantId, u.id, req.headers["user-agent"]);
    return { user: publicUser(u), ...session };
  });

  app.post<{ Params: TP }>("/v1/tenants/:tenantId/auth/logout", async (req) => {
    const token = sessionToken(req);
    if (token) await db.update(authSessions).set({ revokedAt: new Date() }).where(and(eq(authSessions.tokenHash, sha256(token)), isNull(authSessions.revokedAt)));
    return { ok: true };
  });

  app.get<{ Params: TP }>("/v1/tenants/:tenantId/auth/me", async (req) => {
    if (!req.auth?.userId) return { user: null, devIdentity: req.auth?.clerkUserId ?? null, role: req.auth?.role ?? null, mode: authMode() };
    const [u] = await db.select().from(localUsers).where(eq(localUsers.id, req.auth.userId)).limit(1);
    return { user: u ? publicUser(u) : null, mode: authMode() };
  });

  app.post<{ Params: TP; Body: { current?: string; next?: string } }>("/v1/tenants/:tenantId/auth/password", async (req, reply) => {
    if (!req.auth?.userId) return reply.code(400).send({ error: "no_local_account", message: "Sign in with a local account to change a password." });
    const [u] = await db.select().from(localUsers).where(eq(localUsers.id, req.auth.userId)).limit(1);
    if (!u || !(await verifyPassword(String(req.body?.current ?? ""), u.passwordHash))) return reply.code(400).send({ error: "wrong_password", message: "Your current password is not right." });
    const problem = passwordProblem(req.body?.next);
    if (problem) return reply.code(400).send({ error: "weak_password", message: problem });
    await db.update(localUsers).set({ passwordHash: await hashPassword(String(req.body!.next)), mustChangePassword: false, updatedAt: new Date() }).where(eq(localUsers.id, u.id));
    // Sign out every other session for this account.
    const token = sessionToken(req);
    await db.update(authSessions).set({ revokedAt: new Date() }).where(and(eq(authSessions.userId, u.id), isNull(authSessions.revokedAt), token ? ne(authSessions.tokenHash, sha256(token)) : undefined));
    return { ok: true };
  });

  // ---- Account management (users.manage) ----
  const guard = (req: FastifyRequest, reply: FastifyReply) => {
    if (canManageUsers(req)) return true;
    void reply.code(403).send({ error: "forbidden", message: "Only someone who can manage users can do this." });
    return false;
  };

  app.get<{ Params: TP }>("/v1/tenants/:tenantId/users", async (req, reply) => {
    if (!guard(req, reply)) return;
    const rows = await db.select().from(localUsers).where(eq(localUsers.tenantId, req.params.tenantId)).orderBy(localUsers.displayName);
    return { items: rows.map(publicUser), roles: ROLE_PRESETS.map((id) => ({ id, label: PRESET_LABELS[id], permissions: effectivePermissions(id) })), permissions: PERMISSIONS };
  });

  app.post<{ Params: TP; Body: { email?: string; displayName?: string; rolePreset?: string; temporaryPassword?: string; permissionOverrides?: unknown } }>("/v1/tenants/:tenantId/users", async (req, reply) => {
    if (!guard(req, reply)) return;
    const { tenantId } = req.params;
    const b = req.body ?? {};
    const email = String(b.email ?? "").trim().toLowerCase();
    const displayName = String(b.displayName ?? "").trim();
    if (!EMAIL.test(email)) return reply.code(400).send({ error: "invalid_email", message: "Enter a valid email address." });
    if (!displayName || displayName.length > 120) return reply.code(400).send({ error: "invalid_name", message: "Enter a name." });
    if (!isRolePreset(b.rolePreset)) return reply.code(400).send({ error: "invalid_role", message: "Choose a role." });
    const overrides = validOverrides(b.permissionOverrides);
    if (!overrides) return reply.code(400).send({ error: "invalid_permissions", message: "Unknown permission." });
    const problem = passwordProblem(b.temporaryPassword);
    if (problem) return reply.code(400).send({ error: "weak_password", message: `Temporary password: ${problem}` });
    const [taken] = await db.select({ id: localUsers.id }).from(localUsers).where(and(eq(localUsers.tenantId, tenantId), sql`lower(${localUsers.email}) = ${email}`)).limit(1);
    if (taken) return reply.code(409).send({ error: "duplicate_email", message: "Someone already uses that email address." });
    const seats = await seatProblem(db, tenantId);
    if (seats) return reply.code(402).send({ error: "no_seats", message: seats });
    try {
      const [u] = await db
        .insert(localUsers)
        .values({ tenantId, email, displayName, rolePreset: b.rolePreset, permissionOverrides: overrides, passwordHash: await hashPassword(String(b.temporaryPassword)), mustChangePassword: true })
        .returning();
      await syncMembership(db, tenantId, u!.id, b.rolePreset);
      return reply.code(201).send({ user: publicUser(u!) });
    } catch (e) {
      if ((e as { code?: string }).code === "23505") return reply.code(409).send({ error: "duplicate_email", message: "Someone already uses that email address." });
      throw e;
    }
  });

  app.patch<{ Params: TP & { id: string }; Body: { displayName?: string; rolePreset?: string; permissionOverrides?: unknown; active?: boolean; temporaryPassword?: string; unlock?: boolean } }>(
    "/v1/tenants/:tenantId/users/:id",
    async (req, reply) => {
      if (!guard(req, reply)) return;
      const { tenantId, id } = req.params;
      const [u] = await db.select().from(localUsers).where(and(eq(localUsers.tenantId, tenantId), eq(localUsers.id, id))).limit(1);
      if (!u) return reply.code(404).send({ error: "not_found" });
      const b = req.body ?? {};
      const set: Partial<typeof localUsers.$inferInsert> = { updatedAt: new Date() };
      if (b.displayName !== undefined) {
        const n = String(b.displayName).trim();
        if (!n || n.length > 120) return reply.code(400).send({ error: "invalid_name", message: "Enter a name." });
        set.displayName = n;
      }
      if (b.rolePreset !== undefined) {
        if (!isRolePreset(b.rolePreset)) return reply.code(400).send({ error: "invalid_role", message: "Choose a role." });
        set.rolePreset = b.rolePreset;
      }
      if (b.permissionOverrides !== undefined) {
        const o = validOverrides(b.permissionOverrides);
        if (!o) return reply.code(400).send({ error: "invalid_permissions", message: "Unknown permission." });
        set.permissionOverrides = o;
      }
      if (b.active !== undefined) set.active = Boolean(b.active);
      if (set.active === true && !u.active) {
        const seats = await seatProblem(db, tenantId);
        if (seats) return reply.code(402).send({ error: "no_seats", message: seats });
      }
      if (b.unlock) Object.assign(set, { lockedUntil: null, failedAttempts: 0 });
      if (b.temporaryPassword !== undefined) {
        const problem = passwordProblem(b.temporaryPassword);
        if (problem) return reply.code(400).send({ error: "weak_password", message: `Temporary password: ${problem}` });
        Object.assign(set, { passwordHash: await hashPassword(String(b.temporaryPassword)), mustChangePassword: true });
      }
      // Never leave the business without an active owner.
      const losesOwner = u.rolePreset === "owner" && u.active && ((set.rolePreset && set.rolePreset !== "owner") || set.active === false);
      if (losesOwner && (await activeOwners(db, tenantId, u.id)) === 0) return reply.code(409).send({ error: "last_owner", message: "Make someone else an owner first." });
      const [saved] = await db.update(localUsers).set(set).where(eq(localUsers.id, u.id)).returning();
      if (set.rolePreset) await syncMembership(db, tenantId, u.id, set.rolePreset as RolePreset);
      // Turning an account off, or resetting its password, signs it out everywhere.
      if (set.active === false || b.temporaryPassword !== undefined) await db.update(authSessions).set({ revokedAt: new Date() }).where(and(eq(authSessions.userId, u.id), isNull(authSessions.revokedAt)));
      return { user: publicUser(saved!) };
    },
  );
}

