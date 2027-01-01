import { apiHeaders } from "@/lib/api-mutate";
const base = process.env.API_URL ?? "http://127.0.0.1:3001";
export async function GET(_: Request, ctx: { params: Promise<{ reportId: string; index: string }> }) {
  const { reportId, index } = await ctx.params;
  const tenant = process.env.DEV_TENANT_ID;
  if (!tenant || !/^[0-9a-f-]{36}$/i.test(reportId) || !/^\d{1,2}$/.test(index)) return new Response("Not found", { status: 404 });
  const res = await fetch(`${base}/v1/tenants/${tenant}/gallery/${reportId}/${index}`, { headers: (await apiHeaders()), cache: "no-store" }).catch(() => null);
  if (!res?.ok) return new Response("Not found", { status: 404 });
  const type = res.headers.get("content-type") ?? "";
  if (!["image/jpeg", "image/png", "image/webp"].includes(type)) return new Response("Not found", { status: 404 });
  return new Response(await res.arrayBuffer(), { headers: { "content-type": type, "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff" } });
}
