import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { mkdtemp, rm, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { gmailAdapter } from "../../src/lib/mail/gmail.js";
import { graphAdapter } from "../../src/lib/mail/graph.js";
import { AccessTokenExpiredError, CheckpointExpiredError, RateLimitedError, ReauthRequiredError, type FetchLike } from "../../src/lib/mail/errors.js";
import { beginAuthorization, exchangeCode, refreshAccess, takePending } from "../../src/lib/mail/oauth.js";
import { ALL_HISTORY, backoffSeconds, nextStage, windowFor } from "../../src/lib/mail/engine.js";
import { EncryptedFileStore } from "../../src/lib/credential-store.js";
import { validRedirect } from "../../src/routes/v1/mail-accounts.js";

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
type Call = { url: string; init?: RequestInit };
function fake(routes: (url: URL, call: Call) => Response | Promise<Response>): FetchLike & { calls: Call[] } {
  const calls: Call[] = [];
  const f = (async (url: string, init?: RequestInit) => { calls.push({ url, init }); return routes(new URL(url), { url, init }); }) as FetchLike & { calls: Call[] };
  f.calls = calls;
  return f;
}
const token = async () => "access-1";
const raw = (subject: string) => Buffer.from(`Message-ID: <${subject}@example.test>\r\nSubject: ${subject}\r\nFrom: a@example.test\r\n\r\nbody`).toString("base64url");

describe("Gmail adapter (synthetic API)", () => {
  const base = "https://gmail.test/gmail/v1/users/me";
  it("pages a history window, excludes promotions and spam in the query, and decodes raw messages", async () => {
    const f = fake((u) => {
      if (u.pathname.endsWith("/messages") && !u.searchParams.get("pageToken")) return json({ messages: [{ id: "m1" }, { id: "m2" }], nextPageToken: "p2" });
      if (u.pathname.endsWith("/messages")) return json({ messages: [{ id: "m3" }] });
      if (u.pathname.endsWith("/messages/m1")) return json({ raw: raw("hello"), labelIds: ["INBOX"] });
      return json({}, 404);
    });
    const g = gmailAdapter(token, f, base);
    const from = new Date("2026-12-01T00:00:00Z");
    const p1 = await g.listWindow(from, new Date("2026-12-24T00:00:00Z"), null);
    expect(p1).toEqual({ ids: ["m1", "m2"], cursor: "p2" });
    const q = new URL(f.calls[0]!.url).searchParams.get("q")!;
    expect(q).toContain(`after:${from.getTime() / 1000}`);
    expect(q).toContain("-category:promotions");
    expect(q).toContain("-in:spam");
    expect((f.calls[0]!.init!.headers as Record<string, string>).authorization).toBe("Bearer access-1");
    expect(await g.listWindow(from, null, "p2")).toEqual({ ids: ["m3"], cursor: null });
    const m = await g.fetchRaw("m1");
    expect(m!.raw.toString()).toContain("Subject: hello");
    expect(m!.folder).toBe("INBOX");
    expect(await g.fetchRaw("missing")).toBeNull();
  });
  it("polls history, drops spam/promotions, and reports an expired historyId", async () => {
    const f = fake((u) => {
      if (u.searchParams.get("startHistoryId") === "old") return json({ error: { code: 404 } }, 404);
      return json({ history: [{ messagesAdded: [{ message: { id: "n1", labelIds: ["INBOX"] } }, { message: { id: "s1", labelIds: ["SPAM"] } }, { message: { id: "p1", labelIds: ["CATEGORY_PROMOTIONS"] } }] }], historyId: "200" });
    });
    const g = gmailAdapter(token, f, base);
    expect(await g.listIncremental("100", null)).toEqual({ ids: ["n1"], cursor: null, token: "200" });
    await expect(g.listIncremental("old", null)).rejects.toBeInstanceOf(CheckpointExpiredError);
  });
  it("maps 401 to token expiry and 429 / quota 403 to rate limiting with Retry-After", async () => {
    await expect(gmailAdapter(token, fake(() => json({}, 401)), base).address()).rejects.toBeInstanceOf(AccessTokenExpiredError);
    const limited = gmailAdapter(token, fake(() => json({}, 429, { "retry-after": "42" })), base).address();
    await expect(limited).rejects.toMatchObject({ retryAfterSeconds: 42 });
    await expect(gmailAdapter(token, fake(() => json({ error: { errors: [{ reason: "userRateLimitExceeded" }] } }, 403)), base).address()).rejects.toBeInstanceOf(RateLimitedError);
  });
});

describe("Microsoft Graph adapter (synthetic API)", () => {
  const base = "https://graph.test/v1.0";
  it("follows nextLink, skips drafts and removed items, and refuses continuation links to another host", async () => {
    const f = fake((u) => {
      if (u.pathname.endsWith("/me/messages") && !u.searchParams.get("$skiptoken")) return json({ value: [{ id: "a" }, { id: "d", isDraft: true }], "@odata.nextLink": base + "/me/messages?$skiptoken=2" });
      if (u.pathname.endsWith("/me/messages")) return json({ value: [{ id: "b" }] });
      if (u.pathname.endsWith("/delta")) return json({ value: [{ id: "c" }, { id: "x", "@removed": { reason: "deleted" } }], "@odata.deltaLink": base + "/me/mailFolders/inbox/messages/delta?$deltatoken=t2" });
      if (u.pathname.endsWith("/$value")) return new Response("Subject: from graph\r\n\r\nhi");
      return json({}, 404);
    });
    const g = graphAdapter(token, f, base);
    const p1 = await g.listWindow(new Date("2026-12-01T00:00:00Z"), null, null);
    expect(p1.ids).toEqual(["a"]);
    expect((await g.listWindow(new Date(), null, p1.cursor)).ids).toEqual(["b"]);
    const inc = await g.listIncremental(base + "/me/mailFolders/inbox/messages/delta?$deltatoken=t1", null);
    expect(inc).toEqual({ ids: ["c"], cursor: null, token: base + "/me/mailFolders/inbox/messages/delta?$deltatoken=t2" });
    expect((await g.fetchRaw("a"))!.raw.toString()).toContain("from graph");
    await expect(g.listIncremental("https://evil.test/steal", null)).rejects.toThrow("unexpected continuation host");
  });
  it("treats 410 Gone on a deltaLink as an expired checkpoint", async () => {
    const g = graphAdapter(token, fake(() => json({}, 410)), base);
    await expect(g.listIncremental(base + "/me/mailFolders/inbox/messages/delta?$deltatoken=t1", null)).rejects.toBeInstanceOf(CheckpointExpiredError);
  });
});

describe("OAuth (PKCE, loopback)", () => {
  const saved = { ...process.env };
  beforeEach(() => { process.env.SINKUR_GOOGLE_CLIENT_ID = "test-client.apps.example"; process.env.SINKUR_GOOGLE_TOKEN_URL = "https://oauth.test/token"; });
  afterEach(() => { process.env = { ...saved }; });
  it("builds a read-only consent URL with S256 PKCE and consumes state once, per tenant", async () => {
    const { url, state } = beginAuthorization({ tenantId: "t1", provider: "gmail", redirectUri: "http://127.0.0.1:3000/api/oauth/callback" });
    const u = new URL(url);
    expect(u.searchParams.get("scope")).toContain("gmail.readonly");
    expect(u.searchParams.get("scope")).not.toContain("gmail.modify");
    expect(u.searchParams.get("code_challenge_method")).toBe("S256");
    expect(u.searchParams.get("access_type")).toBe("offline");
    expect(takePending(state, "other-tenant")).toBeNull();
    const again = beginAuthorization({ tenantId: "t1", provider: "gmail", redirectUri: "http://127.0.0.1:3000/api/oauth/callback" });
    const p = takePending(again.state, "t1")!;
    expect(p).toBeTruthy();
    expect(takePending(again.state, "t1")).toBeNull();
    const f = fake(async (_u, call) => {
      const body = new URLSearchParams(String(call.init!.body));
      expect(createHash("sha256").update(body.get("code_verifier")!).digest("base64url")).toBe(new URL(again.url).searchParams.get("code_challenge"));
      return json({ access_token: "at", refresh_token: "rt", expires_in: 3600 });
    });
    expect(await exchangeCode(p, "code-1", f)).toMatchObject({ accessToken: "at", refreshToken: "rt" });
  });
  it("turns invalid_grant on refresh into a reconnect requirement", async () => {
    await expect(refreshAccess("gmail", "revoked", fake(() => json({ error: "invalid_grant" }, 400)))).rejects.toBeInstanceOf(ReauthRequiredError);
    await expect(refreshAccess("gmail", "rt", fake(() => json({ error: "server_error" }, 500)))).rejects.not.toBeInstanceOf(ReauthRequiredError);
  });
  it("refuses to start without a configured client", () => {
    delete process.env.SINKUR_MICROSOFT_CLIENT_ID;
    expect(() => beginAuthorization({ tenantId: "t1", provider: "microsoft", redirectUri: "http://127.0.0.1:3000/api/oauth/callback" })).toThrow("provider_not_configured");
  });
});

describe("sync scheduling rules", () => {
  it("expands history 7 → 30 → 90 and only goes further when asked", () => {
    expect(nextStage(undefined, 90)).toBe(7);
    expect(nextStage(7, 90)).toBe(30);
    expect(nextStage(30, 90)).toBe(90);
    expect(nextStage(90, 90)).toBeNull();
    expect(nextStage(90, 0)).toBe(ALL_HISTORY);
    expect(nextStage(undefined, 7)).toBe(7);
    expect(nextStage(7, 7)).toBeNull();
  });
  it("uses non-overlapping windows anchored at the first connection", () => {
    const start = new Date("2026-12-31T00:00:00Z");
    expect(windowFor(7, start)).toMatchObject({ from: "2026-12-24T00:00:00.000Z", to: "2026-12-31T00:00:00.000Z" });
    expect(windowFor(30, start)).toMatchObject({ from: "2026-12-01T00:00:00.000Z", to: "2026-12-24T00:00:00.000Z" });
    expect(windowFor(ALL_HISTORY, start)).toMatchObject({ from: "1970-01-01T00:00:00.000Z" });
  });
  it("backs off exponentially from the five-minute interval, capped at an hour", () => {
    expect([1, 2, 3, 5].map((n) => backoffSeconds(300, n))).toEqual([300, 600, 1200, 3600]);
  });
  it("accepts only loopback OAuth redirects to the callback path", () => {
    expect(validRedirect("http://127.0.0.1:3000/api/oauth/callback")).toBeTruthy();
    expect(validRedirect("http://localhost:41234/api/oauth/callback")).toBeTruthy();
    expect(validRedirect("https://evil.test/api/oauth/callback")).toBeNull();
    expect(validRedirect("http://127.0.0.1:3000/elsewhere")).toBeNull();
    expect(validRedirect("http://127.0.0.1:3000/api/oauth/callback?x=1")).toBeNull();
  });
});

describe("encrypted file credential store", () => {
  it("round-trips secrets without writing them in plain text and deletes them", async () => {
    const dir = await mkdtemp(join(tmpdir(), "sinkur-cred-"));
    try {
      const store = new EncryptedFileStore(dir);
      await store.set("mail:t1:abc", "refresh-token-secret");
      expect(await store.get("mail:t1:abc")).toBe("refresh-token-secret");
      for (const f of await readdir(dir)) expect(await readFile(join(dir, f), "utf8")).not.toContain("refresh-token-secret");
      await store.delete("mail:t1:abc");
      expect(await store.get("mail:t1:abc")).toBeNull();
      await expect(store.set("../escape", "x")).rejects.toThrow("invalid credential reference");
    } finally { await rm(dir, { recursive: true, force: true }); }
  });
});

describe("stored checkpoint tokens", () => {
  it("treats an unreadable token as expired so tracking restarts instead of failing forever", async () => {
    const { parseToken } = await import("../../src/lib/mail/errors.js");
    expect(parseToken<string[]>('["a"]', Array.isArray)).toEqual(["a"]);
    expect(() => parseToken("t0", Array.isArray)).toThrow(CheckpointExpiredError);
    expect(() => parseToken('{"a":1}', Array.isArray)).toThrow(CheckpointExpiredError);
  });
});
