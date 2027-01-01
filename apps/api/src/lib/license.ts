import { createHash, createPublicKey, randomBytes, verify } from "node:crypto";
import { and, count, eq } from "drizzle-orm";
import { commercialLicense, localUsers, type Db } from "@sinkur/db";
import { licenseStatus, validPayload, type LicensePayload, type LicenseStatus } from "@sinkur/domain";

/**
 * License tokens: base64url(JSON payload) + "." + base64url(Ed25519 signature over the payload bytes),
 * issued by the Sinkur publisher and checked here against SINKUR_LICENSE_PUBLIC_KEY.
 *
 * What leaves this computer, and only when a license server is configured: the license id, this
 * installation's random id, the app version and the number of active accounts. No business records.
 */
export const publicKey = () => process.env.SINKUR_LICENSE_PUBLIC_KEY?.replace(/\\n/g, "\n") || null;
export const licenseServer = () => process.env.SINKUR_LICENSE_SERVER?.replace(/\/$/, "") || null;
const APP_VERSION = process.env.SINKUR_VERSION ?? "dev";

export type TokenCheck = { ok: true; payload: LicensePayload } | { ok: false; error: string };

export function verifyToken(token: string, installationId: string, key = publicKey()): TokenCheck {
  if (!key) return { ok: false, error: "This copy of Sinkur has no license key configured, so licenses cannot be checked." };
  const [body, sig, extra] = token.trim().split(".");
  if (!body || !sig || extra !== undefined) return { ok: false, error: "That is not a Sinkur license key." };
  let valid = false;
  try {
    valid = verify(null, Buffer.from(body, "base64url"), createPublicKey(key), Buffer.from(sig, "base64url"));
  } catch {
    return { ok: false, error: "The license key could not be checked." };
  }
  if (!valid) return { ok: false, error: "The license key is not valid." };
  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return { ok: false, error: "The license key is not valid." };
  }
  if (!validPayload(payload)) return { ok: false, error: "The license key is not valid." };
  if (payload.installationId && payload.installationId !== installationId) return { ok: false, error: "This license belongs to a different installation." };
  return { ok: true, payload };
}

export async function licenseRow(db: Db, tenantId: string) {
  const [row] = await db.select().from(commercialLicense).where(eq(commercialLicense.tenantId, tenantId)).limit(1);
  if (row) return row;
  // The trial starts the first time anyone looks.
  await db.insert(commercialLicense).values({ tenantId, trialStartedAt: new Date() }).onConflictDoNothing();
  const [made] = await db.select().from(commercialLicense).where(eq(commercialLicense.tenantId, tenantId)).limit(1);
  return made!;
}

export type FullStatus = LicenseStatus & { installationId: string; lastCheckedAt: Date | null; lastCheckError: string | null; serverConfigured: boolean; keyConfigured: boolean; seatsInUse: number; licenseId: string | null };

export async function activeAccounts(db: Db, tenantId: string) {
  const [r] = await db.select({ n: count() }).from(localUsers).where(and(eq(localUsers.tenantId, tenantId), eq(localUsers.active, true)));
  return Number(r?.n ?? 0);
}

/** The current license status. A stored token that no longer verifies (key changed) counts as no license. */
export async function currentStatus(db: Db, tenantId: string, now = Date.now()): Promise<FullStatus> {
  const row = await licenseRow(db, tenantId);
  const check = row.token ? verifyToken(row.token, row.installationId) : null;
  const payload = check?.ok ? check.payload : null;
  return {
    ...licenseStatus(payload, row.trialStartedAt, now),
    installationId: row.installationId,
    lastCheckedAt: row.lastCheckedAt,
    lastCheckError: row.lastCheckError,
    serverConfigured: Boolean(licenseServer()),
    keyConfigured: Boolean(publicKey()),
    seatsInUse: await activeAccounts(db, tenantId),
    licenseId: payload?.licenseId ?? null,
  };
}

export async function storeToken(db: Db, tenantId: string, token: string, payload: LicensePayload) {
  await licenseRow(db, tenantId);
  await db.update(commercialLicense).set({ token, accountEmail: payload.accountEmail, lastCheckedAt: new Date(), lastCheckError: null, updatedAt: new Date() }).where(eq(commercialLicense.tenantId, tenantId));
}

async function post(path: string, body: unknown) {
  const server = licenseServer();
  if (!server) throw new Error("No license server is configured.");
  const res = await fetch(`${server}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
  const data = (await res.json().catch(() => ({}))) as { token?: string; error?: string; message?: string };
  if (!res.ok) throw Object.assign(new Error(data.message ?? `License server answered ${res.status}.`), { status: res.status, code: data.error });
  return data;
}

/**
 * Asks the license server for a fresh token (renewals, seat changes). Any failure — offline, server down,
 * an error answer — leaves the stored license exactly as it was, so an outage never changes what people can do.
 */
export async function refreshLicense(db: Db, tenantId: string): Promise<{ refreshed: boolean; error: string | null }> {
  const row = await licenseRow(db, tenantId);
  const current = row.token ? verifyToken(row.token, row.installationId) : null;
  if (!current?.ok || !licenseServer()) return { refreshed: false, error: null };
  try {
    const data = await post("/api/v1/licenses/refresh", { licenseId: current.payload.licenseId, installationId: row.installationId, version: APP_VERSION, seatsInUse: await activeAccounts(db, tenantId) });
    const check = data.token ? verifyToken(data.token, row.installationId) : null;
    if (!check?.ok) throw new Error(check ? check.error : "The license server sent no license.");
    await storeToken(db, tenantId, data.token!, check.payload);
    return { refreshed: true, error: null };
  } catch (e) {
    const error = e instanceof Error ? e.message.slice(0, 300) : "Could not reach the license server.";
    await db.update(commercialLicense).set({ lastCheckedAt: new Date(), lastCheckError: error }).where(eq(commercialLicense.tenantId, tenantId));
    return { refreshed: false, error };
  }
}

// ---- Sign-in with a Sinkur account (Google, Microsoft or email at the publisher's portal), PKCE ----
const pending = new Map<string, { tenantId: string; verifier: string; redirectUri: string; expires: number }>();
export const PROVIDERS = ["google", "microsoft", "email"] as const;

export async function startAccountSignIn(db: Db, tenantId: string, provider: string, redirectUri: string) {
  const server = licenseServer();
  if (!server) throw new Error("Account sign-in is not available in this copy. Paste a license key instead.");
  if (!(PROVIDERS as readonly string[]).includes(provider)) throw new Error("Unknown sign-in method.");
  const row = await licenseRow(db, tenantId);
  for (const [k, v] of pending) if (v.expires < Date.now()) pending.delete(k);
  const state = randomBytes(24).toString("base64url");
  const verifier = randomBytes(48).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  pending.set(state, { tenantId, verifier, redirectUri, expires: Date.now() + 10 * 60_000 });
  const q = new URLSearchParams({ provider, installation_id: row.installationId, redirect_uri: redirectUri, state, code_challenge: challenge, code_challenge_method: "S256" });
  return { authorizeUrl: `${server}/oauth/authorize?${q}` };
}

export async function completeAccountSignIn(db: Db, tenantId: string, code: string, state: string) {
  const p = pending.get(state);
  pending.delete(state);
  if (!p || p.tenantId !== tenantId || p.expires < Date.now()) throw Object.assign(new Error("The sign-in expired. Start again."), { code: "invalid_state" });
  const row = await licenseRow(db, tenantId);
  const data = await post("/api/v1/licenses/activate", { code, codeVerifier: p.verifier, redirectUri: p.redirectUri, installationId: row.installationId, version: APP_VERSION, seatsInUse: await activeAccounts(db, tenantId) });
  const check = data.token ? verifyToken(data.token, row.installationId) : null;
  if (!check?.ok) throw new Error(check ? check.error : "The license server sent no license.");
  await storeToken(db, tenantId, data.token!, check.payload);
  return check.payload;
}
