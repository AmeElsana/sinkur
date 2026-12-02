import type { FastifyInstance } from "fastify";
import { and, eq } from "drizzle-orm";
import type { Db } from "@sinkur/db";
import { membershipRevocations, staffMemberships } from "@sinkur/db";
import type { RequestAuth, StaffRole } from "../types/auth.js";
import { resolveClerkUserId } from "../lib/resolve-clerk-user.js";

function parseRole(raw: string | undefined): StaffRole | null {
  if (raw === "admin" || raw === "dispatcher" || raw === "technician") return raw;
  return null;
}

export async function registerTenantAuth(app: FastifyInstance, db: Db) {
  app.addHook("preHandler", async (request, reply) => {
    const tenantId = (request.params as { tenantId?: string }).tenantId;
    if (!tenantId || !request.url.includes(`/v1/tenants/${tenantId}`)) return;

    const fromBearer = await resolveClerkUserId(request.headers.authorization);
    const clerkUserId =
      fromBearer ??
      (request.headers["x-clerk-user-id"] as string | undefined) ??
      process.env.DEV_CLERK_USER_ID ??
      "user_bootstrap_admin";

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

    const headerRole = parseRole(request.headers["x-role"] as string | undefined);
    const role = headerRole ?? (membership.role as StaffRole);

    request.auth = { tenantId, clerkUserId, role } satisfies RequestAuth;
  });
}

export function requireDispatcher(auth: RequestAuth | undefined) {
  return auth?.role === "admin" || auth?.role === "dispatcher";
}

export function requireCollector(auth: RequestAuth | undefined) {
  return (
    auth?.role === "admin" ||
    auth?.role === "dispatcher" ||
    auth?.role === "technician"
  );
}

export function requireAdmin(auth: RequestAuth | undefined) {
  return auth?.role === "admin";
}