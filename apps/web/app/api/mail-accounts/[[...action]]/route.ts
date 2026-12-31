import { apiHeaders } from "@/lib/api-mutate";
const base = process.env.API_URL ?? "http://127.0.0.1:3001";
type Context = { params: Promise<{ action?: string[] }> };
const id = /^[0-9a-f-]{36}$/i;

function allowed(method: string, action: string[]) {
  if (method === "POST" && action.length === 1) return ["imap", "fixture"].includes(action[0]!);
  if (method === "POST" && action.length === 2 && action[0] === "oauth") return action[1] === "start";
  if (method === "POST" && action.length === 2) return id.test(action[0]!) && ["sync", "pause", "resume"].includes(action[1]!);
  if ((method === "PATCH" || method === "DELETE") && action.length === 1) return id.test(action[0]!);
  return false;
}

async function forward(request: Request, ctx: Context) {
  const { action = [] } = await ctx.params;
  const tenant = process.env.DEV_TENANT_ID;
  if (!tenant) return Response.json({ error: "tenant_not_configured" }, { status: 503 });
  if (!allowed(request.method, action)) return Response.json({ error: "not_found" }, { status: 404 });
  // Only the local same-origin UI may change mail connections.
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (origin && new URL(origin).host !== host) return Response.json({ error: "origin_mismatch" }, { status: 403 });
  let body = request.method === "DELETE" ? undefined : await request.text();
  if (body && Buffer.byteLength(body) > 16 * 1024) return Response.json({ error: "too_large" }, { status: 413 });
  if (action[0] === "oauth") {
    // The OAuth result returns to this same local web app.
    const parsed = JSON.parse(body || "{}") as Record<string, unknown>;
    body = JSON.stringify({ ...parsed, redirectUri: `http://${host}/api/oauth/callback` });
  }
  try {
    const res = await fetch(`${base}/v1/tenants/${tenant}/mail-accounts/${action.join("/")}`, { method: request.method, headers: (await apiHeaders("admin")), body: body ?? (request.method === "DELETE" ? undefined : "{}"), cache: "no-store" });
    return new Response(await res.text(), { status: res.status, headers: { "content-type": "application/json" } });
  } catch {
    return Response.json({ error: "api_unavailable" }, { status: 502 });
  }
}
export const POST = forward;
export const PATCH = forward;
export const DELETE = forward;
