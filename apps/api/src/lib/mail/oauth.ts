import { createHash, randomBytes } from "node:crypto";
import { ReauthRequiredError, type FetchLike } from "./errors.js";

export type OAuthProvider = "gmail" | "microsoft";

type ProviderConfig = { authUrl: string; tokenUrl: string; scope: string; clientId?: string; clientSecret?: string; extra: Record<string, string> };

/**
 * Sinkur's own OAuth clients (one Google "Desktop app" client and one Microsoft public client) are configured by
 * the Sinkur publisher through environment variables shipped with the build. Customers never register apps.
 * Both use PKCE with a loopback redirect, so no client secret is required for Microsoft; Google desktop clients
 * have a non-confidential secret that Google documents as safe to embed.
 */
export function providerConfig(provider: OAuthProvider): ProviderConfig {
  if (provider === "gmail") {
    return {
      authUrl: process.env.SINKUR_GOOGLE_AUTH_URL ?? "https://accounts.google.com/o/oauth2/v2/auth",
      tokenUrl: process.env.SINKUR_GOOGLE_TOKEN_URL ?? "https://oauth2.googleapis.com/token",
      scope: "https://www.googleapis.com/auth/gmail.readonly openid email",
      clientId: process.env.SINKUR_GOOGLE_CLIENT_ID,
      clientSecret: process.env.SINKUR_GOOGLE_CLIENT_SECRET,
      extra: { access_type: "offline", prompt: "consent", include_granted_scopes: "true" },
    };
  }
  const tenant = process.env.SINKUR_MICROSOFT_AUTHORITY_TENANT ?? "common";
  return {
    authUrl: process.env.SINKUR_MICROSOFT_AUTH_URL ?? `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/authorize`,
    tokenUrl: process.env.SINKUR_MICROSOFT_TOKEN_URL ?? `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`,
    scope: "offline_access openid email User.Read Mail.Read",
    clientId: process.env.SINKUR_MICROSOFT_CLIENT_ID,
    extra: { prompt: "select_account" },
  };
}

export function providerAvailable(provider: OAuthProvider) {
  return Boolean(providerConfig(provider).clientId);
}

type Pending = { tenantId: string; provider: OAuthProvider; verifier: string; redirectUri: string; reconnectId: string | null; expires: number };
const pending = new Map<string, Pending>();
const b64 = (b: Buffer) => b.toString("base64url");

export function beginAuthorization(input: { tenantId: string; provider: OAuthProvider; redirectUri: string; reconnectId?: string | null; loginHint?: string }) {
  const cfg = providerConfig(input.provider);
  if (!cfg.clientId) throw new Error("provider_not_configured");
  for (const [k, v] of pending) if (v.expires < Date.now()) pending.delete(k);
  const state = b64(randomBytes(24));
  const verifier = b64(randomBytes(48));
  pending.set(state, { tenantId: input.tenantId, provider: input.provider, verifier, redirectUri: input.redirectUri, reconnectId: input.reconnectId ?? null, expires: Date.now() + 10 * 60_000 });
  const qs = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: input.redirectUri,
    response_type: "code",
    scope: cfg.scope,
    state,
    code_challenge: b64(createHash("sha256").update(verifier).digest()),
    code_challenge_method: "S256",
    ...cfg.extra,
    ...(input.loginHint ? { login_hint: input.loginHint } : {}),
  });
  return { url: `${cfg.authUrl}?${qs}`, state };
}

/** One-time use: a state value is consumed whether or not the exchange succeeds. */
export function takePending(state: string, tenantId: string) {
  const p = pending.get(state);
  pending.delete(state);
  if (!p || p.expires < Date.now() || p.tenantId !== tenantId) return null;
  return p;
}

export type TokenSet = { accessToken: string; refreshToken: string | null; expiresAt: number };

async function tokenRequest(provider: OAuthProvider, params: Record<string, string>, fetchImpl: FetchLike): Promise<TokenSet> {
  const cfg = providerConfig(provider);
  if (!cfg.clientId) throw new Error("provider_not_configured");
  const body = new URLSearchParams({ client_id: cfg.clientId, ...(cfg.clientSecret ? { client_secret: cfg.clientSecret } : {}), ...params });
  const res = await fetchImpl(cfg.tokenUrl, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body, signal: AbortSignal.timeout(20000) });
  const json = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string };
  if (!res.ok || !json.access_token) {
    if (json.error === "invalid_grant" || json.error === "interaction_required" || json.error === "consent_required") throw new ReauthRequiredError();
    throw new Error(`token request failed (${res.status}${json.error ? ` ${json.error}` : ""})`);
  }
  return { accessToken: json.access_token, refreshToken: json.refresh_token ?? null, expiresAt: Date.now() + Math.max(60, json.expires_in ?? 3600) * 1000 };
}

export function exchangeCode(p: Pending, code: string, fetchImpl: FetchLike = fetch) {
  return tokenRequest(p.provider, { grant_type: "authorization_code", code, redirect_uri: p.redirectUri, code_verifier: p.verifier }, fetchImpl);
}

export function refreshAccess(provider: OAuthProvider, refreshToken: string, fetchImpl: FetchLike = fetch) {
  return tokenRequest(provider, { grant_type: "refresh_token", refresh_token: refreshToken, scope: providerConfig(provider).scope }, fetchImpl);
}
