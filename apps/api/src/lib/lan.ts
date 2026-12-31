import type { FastifyRequest } from "fastify";
import { eq } from "drizzle-orm";
import { securitySettings, type Db } from "@sinkur/db";

/** Network (LAN) access is off unless the owner turns it on. */
export async function lanSettings(db: Db, tenantId: string) {
  const [row] = await db.select().from(securitySettings).where(eq(securitySettings.tenantId, tenantId)).limit(1);
  return { enabled: row?.lanEnabled ?? false };
}

/** True when the request reached the API from this computer. */
export function isLocalRequest(req: FastifyRequest) {
  const forwarded = req.headers["x-sinkur-client-ip"];
  const ip = typeof forwarded === "string" && trustedProxy(req) ? forwarded : req.ip;
  return ip === "127.0.0.1" || ip === "::1" || ip === "::ffff:127.0.0.1";
}
/** The web server runs on this computer and forwards the browser's address; only trust that header from loopback. */
function trustedProxy(req: FastifyRequest) {
  return req.ip === "127.0.0.1" || req.ip === "::1" || req.ip === "::ffff:127.0.0.1";
}
