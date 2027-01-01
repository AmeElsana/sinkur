/** Provider asked us to slow down; retry after the given number of seconds without counting a failure. */
export class RateLimitedError extends Error {
  constructor(public readonly retryAfterSeconds: number) { super(`rate limited for ${retryAfterSeconds}s`); this.name = "RateLimitedError"; }
}
/** Access token rejected; the engine refreshes once and retries. */
export class AccessTokenExpiredError extends Error {
  constructor() { super("access token expired"); this.name = "AccessTokenExpiredError"; }
}
/** Refresh token revoked or expired: the owner must reconnect the account. */
export class ReauthRequiredError extends Error {
  constructor(message = "Sign-in expired. Reconnect this account.") { super(message); this.name = "ReauthRequiredError"; }
}
/** Incremental token is too old (Gmail historyId 404, Graph 410): fall back to a recent window. */
export class CheckpointExpiredError extends Error {
  constructor() { super("incremental checkpoint expired"); this.name = "CheckpointExpiredError"; }
}

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

function retryAfter(res: Response) {
  const raw = res.headers.get("retry-after");
  const n = raw === null ? NaN : Number(raw);
  if (Number.isFinite(n)) return Math.min(Math.max(Math.ceil(n), 1), 3600);
  const at = raw ? Date.parse(raw) : NaN;
  return Number.isFinite(at) ? Math.min(Math.max(Math.ceil((at - Date.now()) / 1000), 1), 3600) : 60;
}

/** Authenticated provider request with uniform error mapping. Response bodies are never logged. */
export async function providerFetch(fetchImpl: FetchLike, url: string, token: string, init: RequestInit = {}) {
  const res = await fetchImpl(url, { ...init, headers: { ...(init.headers as Record<string, string> | undefined), authorization: `Bearer ${token}` }, signal: init.signal ?? AbortSignal.timeout(30000) });
  if (res.status === 401) throw new AccessTokenExpiredError();
  if (res.status === 429 || res.status === 503) throw new RateLimitedError(retryAfter(res));
  if (res.status === 403) {
    const text = await res.text();
    // Gmail reports per-user quota as 403 rateLimitExceeded/userRateLimitExceeded.
    if (/rate ?limit|quota/i.test(text)) throw new RateLimitedError(retryAfter(res));
    throw new Error(`provider refused access (403)`);
  }
  if (res.status === 404 || res.status === 410) return res;
  if (!res.ok) throw new Error(`provider request failed (${res.status})`);
  return res;
}

/** Parses a stored incremental token; anything unreadable is treated as an expired checkpoint and reset. */
export function parseToken<T>(token: string, valid: (v: unknown) => boolean): T {
  try {
    const v = JSON.parse(token) as unknown;
    if (valid(v)) return v as T;
  } catch { /* fall through */ }
  throw new CheckpointExpiredError();
}
