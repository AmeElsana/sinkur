import { randomUUID } from "node:crypto";
import { apiHeaders } from "@/lib/api-mutate";
const base = process.env.API_URL ?? "http://127.0.0.1:3001";
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const tenant = process.env.DEV_TENANT_ID;
  if (!tenant || !/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ error: "not_found" }, { status: 404 });
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== request.headers.get("host")) return Response.json({ error: "origin_mismatch" }, { status: 403 });
  try {
    const res = await fetch(`${base}/v1/tenants/${tenant}/invoices/${id}/issue`, { method: "POST", headers: { ...(await apiHeaders()), "idempotency-key": randomUUID() }, body: "{}", cache: "no-store" });
    return new Response(await res.text(), { status: res.status, headers: { "content-type": "application/json" } });
  } catch {
    return Response.json({ error: "api_unavailable" }, { status: 502 });
  }
}
