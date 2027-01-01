import { apiHeaders } from "@/lib/api-mutate";
const base = process.env.API_URL ?? "http://127.0.0.1:3001";
type Context = { params: Promise<{ action?: string[] }> };
const id = /^[0-9a-f-]{36}$/i;
const actions = ["accept", "reject", "restore", "reopen", "merge", "split", "move", "remember"];

async function forward(request: Request, ctx: Context) {
  const { action = [] } = await ctx.params;
  const tenant = process.env.DEV_TENANT_ID;
  if (!tenant) return Response.json({ error: "tenant_not_configured" }, { status: 503 });
  const ok = (request.method === "PATCH" && action.length === 1 && id.test(action[0]!))
    || (request.method === "POST" && action.length === 2 && id.test(action[0]!) && actions.includes(action[1]!))
    || (request.method === "POST" && action.length === 1 && action[0] === "bulk");
  if (!ok) return Response.json({ error: "not_found" }, { status: 404 });
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== request.headers.get("host")) return Response.json({ error: "origin_mismatch" }, { status: 403 });
  const body = await request.text();
  if (Buffer.byteLength(body) > 64 * 1024) return Response.json({ error: "too_large" }, { status: 413 });
  try {
    const res = await fetch(`${base}/v1/tenants/${tenant}/records/${action.join("/")}`, { method: request.method, headers: (await apiHeaders()), body: body || "{}", cache: "no-store" });
    return new Response(await res.text(), { status: res.status, headers: { "content-type": "application/json" } });
  } catch {
    return Response.json({ error: "api_unavailable" }, { status: 502 });
  }
}
export const POST = forward;
export const PATCH = forward;
