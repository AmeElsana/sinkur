import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { authSessions, localUsers, type Db } from "@sinkur/db";
import { effectivePermissions, isRolePreset, type Permission } from "@sinkur/domain";

type ScryptOpts = { N: number; r: number; p: number; maxmem: number };
const PARAMS: ScryptOpts = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
function scrypt(pw: string, salt: Buffer, len: number, opts: ScryptOpts): Promise<Buffer> {
  return new Promise((resolve, reject) => scryptCb(pw, salt, len, opts, (err, key) => (err ? reject(err) : resolve(key))));
}

/** scrypt with a random salt; the stored string records its parameters so they can be raised later. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 32, PARAMS);
  return ["scrypt", PARAMS.N, PARAMS.r, PARAMS.p, salt.toString("base64url"), hash.toString("base64url")].join(":");
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [kind, n, r, p, salt, hash] = stored.split(":");
  if (kind !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64url");
  const actual = await scrypt(password, Buffer.from(salt, "base64url"), expected.length, { N: Number(n), r: Number(r), p: Number(p), maxmem: PARAMS.maxmem });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** At least 10 characters and not trivially predictable. */
export function passwordProblem(pw: unknown): string | null {
  if (typeof pw !== "string" || pw.length < 10) return "Use at least 10 characters.";
  if (pw.length > 200) return "Use at most 200 characters.";
  if (/^(.)\1+$/.test(pw) || /^\d+$/.test(pw)) return "Choose a less predictable password.";
  return null;
}

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const SESSION_DAYS = 14;
export const IDLE_HOURS = 12;
export const MAX_FAILED = 5;
export const LOCK_MINUTES = 15;

export async function createSession(db: Db, tenantId: string, userId: string, userAgent: string | undefined) {
  const token = "ss_" + randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await db.insert(authSessions).values({ tenantId, userId, tokenHash: sha256(token), expiresAt, userAgent: userAgent?.slice(0, 200) ?? null });
  return { token, expiresAt };
}

export type SessionAuth = { userId: string; tenantId: string; clerkUserId: string; permissions: Permission[]; rolePreset: string; displayName: string; email: string; mustChangePassword: boolean };

/** Resolves a session token. Expired, idle, revoked and deactivated sessions fail. */
export async function resolveSession(db: Db, token: string, tenantId: string): Promise<SessionAuth | null> {
  if (!token.startsWith("ss_") || token.length > 100) return null;
  const now = new Date();
  const [row] = await db
    .select({ s: authSessions, u: localUsers })
    .from(authSessions)
    .innerJoin(localUsers, eq(localUsers.id, authSessions.userId))
    .where(and(eq(authSessions.tokenHash, sha256(token)), eq(authSessions.tenantId, tenantId), isNull(authSessions.revokedAt), gt(authSessions.expiresAt, now)))
    .limit(1);
  if (!row || !row.u.active || !isRolePreset(row.u.rolePreset)) return null;
  const idle = now.getTime() - row.s.lastSeenAt.getTime();
  if (idle > IDLE_HOURS * 3600_000) {
    await db.update(authSessions).set({ revokedAt: now }).where(eq(authSessions.id, row.s.id));
    return null;
  }
  if (idle > 60_000) await db.update(authSessions).set({ lastSeenAt: now }).where(eq(authSessions.id, row.s.id));
  return {
    userId: row.u.id,
    tenantId,
    clerkUserId: localSubject(row.u.id),
    permissions: effectivePermissions(row.u.rolePreset, row.u.permissionOverrides),
    rolePreset: row.u.rolePreset,
    displayName: row.u.displayName,
    email: row.u.email,
    mustChangePassword: row.u.mustChangePassword,
  };
}

/** The subject a local account uses wherever older tables store a user id (staff_memberships, assignments). */
export const localSubject = (userId: string) => `local:${userId}`;

/** "dev" honors the development identity header; "local" requires a signed-in local account. */
export function authMode(): "dev" | "local" {
  return process.env.SINKUR_AUTH_MODE === "local" ? "local" : "dev";
}
