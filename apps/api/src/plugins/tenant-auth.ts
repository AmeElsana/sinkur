import type { FastifyInstance } from "fastify";
import { and, eq } from "drizzle-orm";
import type { Db } from "@sinkur/db";
import { membershipRevocations, staffMemberships } from "@sinkur/db";
import type { RequestAuth, StaffRole } from "../types/auth.js";
import { resolveClerkUserId } from "../lib/resolve-clerk-user.js";
import { authMode, resolveSession } from "../lib/local-auth.js";
import { isLocalRequest, lanSettings } from "../lib/lan.js";

export async function registerTenantAuth(app: FastifyInstance, db: Db) {
  app.addHook("preHandler", async (request, reply) => {
    const tenantId = (request.params as { tenantId?: string }).tenantId;
    if (!tenantId || !request.url.includes(`/v1/tenants/${tenantId}`)) return;

    // Sign-in endpoints are reachable without a session.
    const path = request.url.split("?")[0] ?? "";
    if (/\/auth\/(login|bootstrap|status)$/.test(path)) return;

    // Requests from other computers need network access turned on, and always need a signed-in account.
    const local = isLocalRequest(request);
    if (!local && !(await lanSettings(db, tenantId)).enabled) {
      return reply.status(403).send({ error: "lan_disabled", message: "Network access is turned off for this business." });
    }

    // A local session decides who you are. Without one, the development header is honored only in dev mode.
    const header = request.headers["x-sinkur-session"];
    const sessionToken = typeof header === "string" && header ? header : undefined;
    let permissions: string[] | undefined;
    let userId: string | undefined;
    let clerkUserId: string;
    if (sessionToken) {
      const session = await resolveSession(db, sessionToken, tenantId);
      if (!session) return reply.status(401).send({ error: "session_expired", message: "Please sign in again." });
      clerkUserId = session.clerkUserId;
      permissions = session.permissions;
      userId = session.userId;
    } else if (authMode() === "local" || !local) {
      return reply.status(401).send({ error: "login_required", message: "Sign in to continue." });
    } else {
      const fromBearer = await resolveClerkUserId(request.headers.authorization);
      clerkUserId =
        fromBearer ??
        (request.headers["x-clerk-user-id"] as string | undefined) ??
        process.env.DEV_CLERK_USER_ID ??
        "user_bootstrap_admin";
    }

    const [revoked] = await db
      .select()
      .from(membershipRevocations)
      .where(
        and(
          eq(membershipRevocations.tenantId, tenantId),
          eq(membershipRevocations.subject, clerkUserId),
        ),
      )
      .limit(1);

    if (revoked) {
      return reply.status(403).send({
        error: "membership_revoked",
        message: "Revocation log denies access despite recovered snapshot",
      });
    }

    const [membership] = await db
      .select()
      .from(staffMemberships)
      .where(
        and(
          eq(staffMemberships.tenantId, tenantId),
          eq(staffMemberships.clerkUserId, clerkUserId),
        ),
      )
      .limit(1);

    if (!membership) {
      return reply.status(403).send({ error: "forbidden", message: "No tenant membership" });
    }

    const role = membership.role as StaffRole;

    request.auth = { tenantId, clerkUserId, role, ...(permissions ? { permissions, userId } : {}) } satisfies RequestAuth;
  });
}

/** Signed-in local accounts are checked by permission; the development header keeps the original role rules. */
export function can(auth: RequestAuth | undefined, permission: string) {
  return Boolean(auth?.permissions?.includes(permission));
}

export function requireDispatcher(auth: RequestAuth | undefined) {
  if (auth?.permissions) return can(auth, "office.access");
  return auth?.role === "admin" || auth?.role === "dispatcher";
}

export function requireCollector(auth: RequestAuth | undefined) {
  if (auth?.permissions) return can(auth, "office.access") || can(auth, "field.access");
  return auth?.role === "admin" || auth?.role === "dispatcher" || auth?.role === "technician";
}

export function requireAdmin(auth: RequestAuth | undefined) {
  if (auth?.permissions) return can(auth, "settings.manage");
  return auth?.role === "admin";
}

/** A permission check for signed-in accounts, falling back to a role rule for the development header. */
export function requirePermission(auth: RequestAuth | undefined, permission: string, legacy: (a: RequestAuth | undefined) => boolean) {
  return auth?.permissions ? can(auth, permission) : legacy(auth);
}
