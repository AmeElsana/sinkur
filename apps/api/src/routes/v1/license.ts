import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { eq } from "drizzle-orm";
import { commercialLicense, type Db } from "@sinkur/db";
import { completeAccountSignIn, currentStatus, licenseRow, refreshLicense, startAccountSignIn, storeToken, verifyToken } from "../../lib/license.js";
import { requireDispatcher, requirePermission } from "../../plugins/tenant-auth.js";

type TP = { tenantId: string };
const isAdminRole = (a: FastifyRequest["auth"]) => a?.role === "admin";
const ownerOnly = (req: FastifyRequest, reply: FastifyReply) => {
  if (requirePermission(req.auth, "users.manage", isAdminRole)) return true;
  void reply.code(403).send({ error: "forbidden", message: "Only the owner can manage the license." });
  return false;
};
const CHECK_EVERY_MS = 24 * 3600_000;

export async function registerLicense(app: FastifyInstance, db: Db) {
  /** Status for the banner and the license page. Reading never depends on the license server being up. */
  app.get<{ Params: TP }>("/v1/tenants/:tenantId/license", async (req, reply) => {
    if (!requireDispatcher(req.auth) && !requirePermission(req.auth, "field.access", () => false)) return reply.code(403).send({ error: "forbidden" });
    const { tenantId } = req.params;
    const status = await currentStatus(db, tenantId);
    // Renew quietly in the background once a day; the answer does not wait for it.
    if (status.licenseId && status.serverConfigured && (!status.lastCheckedAt || Date.now() - status.lastCheckedAt.getTime() > CHECK_EVERY_MS)) void refreshLicense(db, tenantId).catch(() => undefined);
    return status;
  });

  app.post<{ Params: TP; Body: { token?: string } }>("/v1/tenants/:tenantId/license/activate", async (req, reply) => {
    if (!ownerOnly(req, reply)) return;
    const row = await licenseRow(db, req.params.tenantId);
    const token = String(req.body?.token ?? "").trim();
    if (!token || token.length > 4000) return reply.code(400).send({ error: "invalid_license", message: "Paste the license key you received." });
    const check = verifyToken(token, row.installationId);
    if (!check.ok) return reply.code(400).send({ error: "invalid_license", message: check.error });
    await storeToken(db, req.params.tenantId, token, check.payload);
    return currentStatus(db, req.params.tenantId);
  });

  app.post<{ Params: TP }>("/v1/tenants/:tenantId/license/refresh", async (req, reply) => {
    if (!ownerOnly(req, reply)) return;
    const r = await refreshLicense(db, req.params.tenantId);
    return { ...r, status: await currentStatus(db, req.params.tenantId) };
  });

  app.delete<{ Params: TP }>("/v1/tenants/:tenantId/license", async (req, reply) => {
    if (!ownerOnly(req, reply)) return;
    await licenseRow(db, req.params.tenantId);
    await db.update(commercialLicense).set({ token: null, accountEmail: null, lastCheckError: null, updatedAt: new Date() }).where(eq(commercialLicense.tenantId, req.params.tenantId));
    return currentStatus(db, req.params.tenantId);
  });

  app.post<{ Params: TP; Body: { provider?: string; redirectUri?: string } }>("/v1/tenants/:tenantId/license/connect/start", async (req, reply) => {
    if (!ownerOnly(req, reply)) return;
    const redirectUri = String(req.body?.redirectUri ?? "");
    if (!/^http:\/\/(localhost|127\.0\.0\.1):\d+\/api\/license\/callback$/.test(redirectUri)) return reply.code(400).send({ error: "invalid_redirect", message: "Sign-in must return to this computer." });
    try {
      return await startAccountSignIn(db, req.params.tenantId, String(req.body?.provider ?? ""), redirectUri);
    } catch (e) {
      return reply.code(409).send({ error: "unavailable", message: (e as Error).message });
    }
  });

  app.post<{ Params: TP; Body: { code?: string; state?: string } }>("/v1/tenants/:tenantId/license/connect/complete", async (req, reply) => {
    if (!ownerOnly(req, reply)) return;
    try {
      const payload = await completeAccountSignIn(db, req.params.tenantId, String(req.body?.code ?? ""), String(req.body?.state ?? ""));
      return { accountEmail: payload.accountEmail, status: await currentStatus(db, req.params.tenantId) };
    } catch (e) {
      const code = (e as { code?: string }).code;
      return reply.code(code === "invalid_state" ? 400 : 502).send({ error: code ?? "activation_failed", message: (e as Error).message });
    }
  });
}
