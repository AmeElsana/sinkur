import { apiHeaders } from "@/lib/api-mutate";
const base = process.env.API_URL ?? "http://127.0.0.1:3001";
export async function PUT(request: Request) {
  const tenant = process.env.DEV_TENANT_ID;
  if (!tenant) return Response.json({ error: "tenant_not_configured" }, { status: 503 });
  // Only the local same-origin UI may change the business profile through this proxy.
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== request.headers.get("host")) return Response.json({ error: "origin_mismatch" }, { status: 403 });
  const body = await request.text();
  if (Buffer.byteLength(body) > 64 * 1024) return Response.json({ error: "too_large" }, { status: 413 });
  try {
    const res = await fetch(`${base}/v1/tenants/${tenant}/profile`, { method: "PUT", headers: (await apiHeaders("admin")), body: body || "{}", cache: "no-store" });
    return new Response(await res.text(), { status: res.status, headers: { "content-type": "application/json" } });
  } catch {
    return Response.json({ error: "api_unavailable" }, { status: 502 });
  }
}
