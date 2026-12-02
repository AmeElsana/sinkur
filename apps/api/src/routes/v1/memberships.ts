import type { FastifyInstance } from "fastify";
import type { Db } from "@sinkur/db";
import { membershipRevocations, staffMemberships } from "@sinkur/db";
import { requireAdmin } from "../../plugins/tenant-auth.js";
interface RevokeBody {
  clerkUserId: string;
}

export async function registerMembershipRoutes(app: FastifyInstance, db: Db) {
  app.post<{
    Params: { tenantId: string };
    Body: { clerkUserId: string; role: string };
  }>("/v1/tenants/:tenantId/memberships/sandbox/grant", async (request, reply) => {
    if (process.env.ALLOW_MEMBERSHIP_SANDBOX !== "1") {
      return reply.status(404).send({ error: "not_found" });
    }
    if (!requireAdmin(request.auth)) {
      return reply.status(403).send({ error: "forbidden" });
    }
    const { tenantId } = request.params;
    const { clerkUserId, role } = request.body ?? {};
    if (!clerkUserId || !role) {
      return reply.status(400).send({ error: "invalid_body" });
    }
    const [row] = await db
      .insert(staffMemberships)
      .values({ tenantId, clerkUserId, role })
      .onConflictDoNothing()
      .returning();
    return reply.status(201).send(row ?? { clerkUserId, role, note: "already_granted" });
  });

  app.post<{ Params: { tenantId: string }; Body: RevokeBody }>(
    "/v1/tenants/:tenantId/memberships/revoke",
    async (request, reply) => {
      if (!requireAdmin(request.auth)) {
        return reply.status(403).send({ error: "forbidden" });
      }
      const { tenantId } = request.params;
      const clerkUserId = request.body?.clerkUserId?.trim();
      if (!clerkUserId) {
        return reply.status(400).send({ error: "missing_clerk_user_id" });
      }

      const [row] = await db
        .insert(membershipRevocations)
        .values({ tenantId, subject: clerkUserId })
        .returning();

      return reply.status(201).send({
        id: row!.id,
        subject: clerkUserId,
        revokedAt: row!.revokedAt.toISOString(),
      });
    },
  );
}
