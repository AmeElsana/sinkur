import type { FastifyInstance } from "fastify";
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@sinkur/db";
import { membershipRevocations, staffMemberships } from "@sinkur/db";
import type { RequestAuth, StaffRole } from "../types/auth.js";
import { resolveClerkUserId } from "../lib/resolve-clerk-user.js";
import { authMode, resolveSession, sha256, IDLE_HOURS } from "../lib/local-auth.js";
import { isLocalRequest, lanSettings } from "../lib/lan.js";

export async function registerTenantAuth(app: FastifyInstance, db: Db) {
  app.addHook("preHandler", async (request, reply) => {
    const tenantId = (request.params as { tenantId?: string }).tenantId;
    if (tenantId === undefined) return;
    if (!tenantId) return reply.status(400).send({ error: "missing_tenant" });

    // Sign-in endpoints are reachable without a session.
    const route = request.routeOptions.url;
    if (route === "/v1/tenants/:tenantId/auth/login" ||
        route === "/v1/tenants/:tenantId/auth/bootstrap" ||
        route === "/v1/tenants/:tenantId/auth/status") return;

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
      if (!session && process.env.SINKUR_VISIT_PREVIEW === "1" && local &&
          (route?.includes("/estimates/:estimateId/digital") || route?.startsWith("/v1/tenants/:tenantId/visit-invitations") || route?.startsWith("/v1/tenants/:tenantId/booking-requests")) &&
          sessionToken.startsWith("ss_") && sessionToken.length <= 100) {
        // Attribute a wrong-business attempt only to the authenticated session's owner.
        const booking = route.includes("/booking-requests");
        const table = route.includes("/digital") ? sql`digital_events` : booking ? sql`booking_audit` : sql`visit_invitation_audit`;
        const action = booking ? route.split("/").at(-1)! : request.method === "GET" ? "list" : route.endsWith("/revoke") ? "revoke" : "issue";
        await db.execute(sql`
          insert into ${table}(tenant_id,actor,action,denied)
          select s.tenant_id, 'local:' || u.id, ${action}, true
          from auth_sessions s join local_users u on u.id = s.user_id and u.tenant_id = s.tenant_id
          where s.token_hash = ${sha256(sessionToken)} and s.tenant_id <> ${tenantId}
          and u.active and s.revoked_at is null and s.expires_at > now()
          and s.last_seen_at > now() - ${IDLE_HOURS} * interval '1 hour'`);
      }
      if (!session) return reply.status(401).send({ error: "session_expired", message: "Please sign in again." });
      clerkUserId = session.clerkUserId;
      permissions = session.permissions;
      userId = session.userId;
    } else if (authMode() === "local" || !local) {
      return reply.status(401).send({ error: "login_required", message: "Sign in to continue." });
    } else {
      const fromBearer = await resolveClerkUserId(request.headers.authorization);
      if (!fromBearer && (request.headers.authorization !== undefined || process.env.CLERK_SECRET_KEY?.trim())) {
        return reply.status(401).send({ error: "login_required", message: "Sign in to continue." });
      }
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
