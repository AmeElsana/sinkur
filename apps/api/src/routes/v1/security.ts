import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { desc, eq } from "drizzle-orm";
import { backupRuns, securitySettings, type Db } from "@sinkur/db";
import { backupPath, createBackup, listBackups, restoreBackup } from "../../lib/backup.js";
import { backupDir } from "../../lib/data-dir.js";
import { credentialStore } from "../../lib/credential-store.js";
import { isLocalRequest, lanSettings } from "../../lib/lan.js";
import { requirePermission } from "../../plugins/tenant-auth.js";
import { currentStatus } from "../../lib/license.js";
import { hasFeature } from "@sinkur/domain";

type TP = { tenantId: string };
const isAdminRole = (a: FastifyRequest["auth"]) => a?.role === "admin";

function allow(req: FastifyRequest, reply: FastifyReply, permission: string) {
  if (requirePermission(req.auth, permission, isAdminRole)) return true;
  void reply.code(403).send({ error: "forbidden", message: "You do not have permission to do this." });
  return false;
}

export async function registerSecurity(app: FastifyInstance, db: Db) {
  app.get<{ Params: TP }>("/v1/tenants/:tenantId/security", async (req, reply) => {
    if (!allow(req, reply, "users.manage")) return;
    const lan = await lanSettings(db, req.params.tenantId);
    return { lanEnabled: lan.enabled, authMode: process.env.SINKUR_AUTH_MODE === "local" ? "local" : "dev", backupDir: backupDir() };
  });

  /** Turning network access on or off is only possible from the computer Sinkur runs on. */
  app.put<{ Params: TP; Body: { lanEnabled?: boolean } }>("/v1/tenants/:tenantId/security", async (req, reply) => {
    if (!allow(req, reply, "users.manage")) return;
    if (!isLocalRequest(req)) return reply.code(403).send({ error: "local_only", message: "Change network access on the computer where Sinkur is installed." });
    if (typeof req.body?.lanEnabled !== "boolean") return reply.code(400).send({ error: "invalid", message: "lanEnabled must be true or false." });
    if (req.body.lanEnabled && process.env.SINKUR_AUTH_MODE !== "local") return reply.code(409).send({ error: "accounts_required", message: "Turn on sign-in with local accounts before allowing other computers to connect." });
    // Turning network access on needs it in the license; turning it off is always allowed.
    if (req.body.lanEnabled) {
      const license = await currentStatus(db, req.params.tenantId);
      if (!hasFeature(license, "lan")) return reply.code(402).send({ error: "not_licensed", message: `Network access is not included. ${license.message}` });
    }
    await db
      .insert(securitySettings)
      .values({ tenantId: req.params.tenantId, lanEnabled: req.body.lanEnabled })
      .onConflictDoUpdate({ target: securitySettings.tenantId, set: { lanEnabled: req.body.lanEnabled, updatedAt: new Date() } });
    return { lanEnabled: req.body.lanEnabled };
  });

  app.get<{ Params: TP }>("/v1/tenants/:tenantId/backups", async (req, reply) => {
    if (!allow(req, reply, "backup.manage")) return;
    const [files, runs] = await Promise.all([
      listBackups(req.params.tenantId),
      db.select().from(backupRuns).where(eq(backupRuns.tenantId, req.params.tenantId)).orderBy(desc(backupRuns.createdAt)).limit(20),
    ]);
    return { directory: backupDir(), files, runs };
  });

  app.post<{ Params: TP }>("/v1/tenants/:tenantId/backups", async (req, reply) => {
    if (!allow(req, reply, "backup.manage")) return;
    const { tenantId } = req.params;
    try {
      const r = await createBackup(db, tenantId);
      await db.insert(backupRuns).values({ tenantId, kind: "backup", fileName: r.fileName, sha256: r.sha256, bytes: r.bytes, rowCount: r.rows, status: "ok", createdBy: req.auth?.clerkUserId ?? null });
      return reply.code(201).send({ fileName: r.fileName, bytes: r.bytes, rows: r.rows, tables: r.tables });
    } catch (e) {
      req.log.error({ err: e }, "backup failed");
      await db.insert(backupRuns).values({ tenantId, kind: "backup", fileName: "-", status: "failed", error: e instanceof Error ? e.message.slice(0, 300) : "failed", createdBy: req.auth?.clerkUserId ?? null });
      return reply.code(500).send({ error: "backup_failed", message: "The backup could not be written. Check that the backup folder exists and has free space." });
    }
  });

  /** Restoring replaces this business's data. Local computer only; the caller must type the file name back to confirm. */
  app.post<{ Params: TP; Body: { fileName?: string; confirm?: string } }>("/v1/tenants/:tenantId/backups/restore", async (req, reply) => {
    if (!allow(req, reply, "backup.manage")) return;
    if (!isLocalRequest(req)) return reply.code(403).send({ error: "local_only", message: "Restore on the computer where Sinkur is installed." });
    const { tenantId } = req.params;
    const fileName = String(req.body?.fileName ?? "");
    const path = backupPath(fileName);
    if (!path) return reply.code(400).send({ error: "invalid_file", message: "Choose a backup from the list." });
    if (req.body?.confirm !== fileName) return reply.code(400).send({ error: "confirm_required", message: "Confirm the restore by sending the file name back." });
    try {
      await stat(path);
    } catch {
      return reply.code(404).send({ error: "not_found", message: "That backup file is not in the backup folder." });
    }
    try {
      const store = await credentialStore();
      const r = await restoreBackup(db, path, { expectTenantId: tenantId, credentialExists: async (ref) => (await store.get(ref)) !== null });
      await db.insert(backupRuns).values({ tenantId, kind: "restore", fileName, rowCount: r.rows, status: "ok", createdBy: req.auth?.clerkUserId ?? null });
      return r;
    } catch (e) {
      const code = (e as { code?: string }).code;
      await db.insert(backupRuns).values({ tenantId, kind: "restore", fileName, status: "failed", error: e instanceof Error ? e.message.slice(0, 300) : "failed", createdBy: req.auth?.clerkUserId ?? null }).catch(() => undefined);
      if (code === "receipt_conflict" || code === "wrong_tenant" || code === "newer_backup") return reply.code(409).send({ error: code, message: (e as Error).message });
      if (e instanceof Error && /damaged|integrity|not a Sinkur backup/.test(e.message)) return reply.code(422).send({ error: "invalid_backup", message: e.message });
      req.log.error({ err: e }, "restore failed");
      return reply.code(500).send({ error: "restore_failed", message: "The restore did not complete and nothing was changed." });
    }
  });

  app.get<{ Params: TP & { fileName: string } }>("/v1/tenants/:tenantId/backups/:fileName/download", async (req, reply) => {
    if (!allow(req, reply, "backup.manage")) return;
    const path = backupPath(req.params.fileName);
    if (!path || !req.params.fileName.startsWith(`sinkur-${req.params.tenantId}-`)) return reply.code(404).send({ error: "not_found" });
    try {
      await stat(path);
    } catch {
      return reply.code(404).send({ error: "not_found" });
    }
    return reply
      .header("content-type", "application/octet-stream")
      .header("content-disposition", `attachment; filename="${req.params.fileName}"`)
      .send(createReadStream(path));
  });
}
