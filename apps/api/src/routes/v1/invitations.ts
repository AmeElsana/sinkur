import { createHash, randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Db } from "@sinkur/db";
import { sql } from "drizzle-orm";
import { requireDispatcher } from "../../plugins/tenant-auth.js";
import { isLocalRequest } from "../../lib/lan.js";
import { businessZone } from "../../lib/booking-input.js";
import { visitPage } from "./visit-page.js";

export const digest = (secret: string) => createHash("sha256").update(secret).digest("hex");
const metadata = sql`id, issued_at as "issuedAt", expires_at as "expiresAt", revoked_at as "revokedAt",
  expires_at <= statement_timestamp() as expired`;

export function enabled(req: FastifyRequest) {
  return process.env.SINKUR_VISIT_PREVIEW === "1" && process.env.SINKUR_LAN !== "1"
    && (process.env.API_HOST ?? "127.0.0.1") === "127.0.0.1"
    && req.ip === "127.0.0.1" && isLocalRequest(req);
}

export function registerInvitations(app: FastifyInstance, db: Db) {
  const root = "/v1/tenants/:tenantId/visit-invitations";
  const unavailable = { error: "unavailable" };
  for (const action of ["issue", "list", "revoke"] as const) {
    app.route<{ Params: { tenantId: string; id?: string } }>({
      method: action === "list" ? "GET" : "POST",
      url: action === "revoke" ? root + "/:id/revoke" : root,
      async handler(req, reply) {
        reply.header("Cache-Control", "no-store");
        if (!enabled(req)) return reply.code(404).send(unavailable);
        const auth = req.auth;
        if (!auth) return reply.code(401).send(unavailable);
        if (!auth.userId) return reply.code(401).send(unavailable);
        const { tenantId, clerkUserId, role } = auth;
        const audit = (denied: boolean, id: string | null = null) => sql`
          insert into visit_invitation_audit (tenant_id,actor,action,denied,invitation_id)
          values (${tenantId},${clerkUserId},${action},${denied},${id})`;
        if (tenantId !== req.params.tenantId || !requireDispatcher(auth) ||
            (role !== "admin" && role !== "dispatcher")) {
          await db.execute(audit(true));
          return reply.code(403).send(unavailable);
        }
        if (action === "list") {
          const items = await db.execute(sql`select ${metadata} from visit_invitations
            where tenant_id = ${tenantId} order by issued_at desc`);
          return { items };
        }
        if (action === "issue") {
          const secret = randomBytes(32).toString("base64url");
          const item = await db.transaction(async tx => {
            const [row] = await tx.execute<{ id: string }>(sql`
              insert into visit_invitations (tenant_id,issuer,digest)
              values (${tenantId},${clerkUserId},${digest(secret)}) returning ${metadata}`);
            if (!row) throw new Error("Missing invitation");
            await tx.execute(audit(false, row.id));
            return row;
          });
          return reply.code(201).send({ item, secret });
        }
        const id = req.params.id ?? "";
        const found = await db.transaction(async tx => {
          const [row] = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)
            ? await tx.execute(sql`select revoked_at from visit_invitations
                where tenant_id = ${tenantId} and id = ${id} for update`) : [];
          if (!row) {
            await tx.execute(audit(true));
            return false;
          }
          if (!row.revoked_at) {
            await tx.execute(sql`update visit_invitations set revoked_at = statement_timestamp()
              where tenant_id = ${tenantId} and id = ${id}`);
            await tx.execute(audit(false, id));
          }
          return true;
        });
        return found ? { revoked: true } : reply.code(404).send(unavailable);
      },
    });
  }

  app.get("/visit", async (req, reply) => {
    if (!enabled(req)) return reply.code(404).send(unavailable);
    const nonce = randomBytes(18).toString("base64");
    return reply.type("text/html").headers({
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`,
    }).send(visitPage(nonce, businessZone()));
  });

  app.post<{ Body: { secret?: unknown } }>("/visit/resolve", { bodyLimit: 256 }, async (req, reply) => {
    reply.header("Cache-Control", "no-store");
    const secret = req.body?.secret;
    if (!enabled(req) || typeof secret !== "string" || !/^[\w-]{43}$/.test(secret)) {
      return reply.code(404).send(unavailable);
    }
    const [row] = await db.execute(sql`
      select coalesce(p.business_name,t.name) as "businessName", i.purpose, i.expires_at as "expiresAt"
      from visit_invitations i join tenants t on t.id = i.tenant_id
      left join business_profiles p on p.tenant_id = i.tenant_id
      where i.digest = ${digest(secret)} and i.purpose = 'visit_request'
        and i.revoked_at is null and i.expires_at > statement_timestamp()`);
    return row ?? reply.code(404).send(unavailable);
  });
}
