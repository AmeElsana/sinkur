import { apiHeaders } from "@/lib/api-mutate";
const base = process.env.API_URL ?? "http://127.0.0.1:3001";
type Context = { params: Promise<{ path: string[] }> };
const ID = "[0-9a-f-]{36}";
// Only these tenant API calls can be made from the browser.
const ALLOWED: Record<string, RegExp[]> = {
  POST: [/^receipts\/(instructions|import|post|reverse)$/, new RegExp(`^estimates/${ID}/digital/(save|discard|issue|rotate|withdraw|revoke)$`), /^tasks$/, new RegExp(`^jobs/${ID}/appointments$`), /^saved-views$/, /^templates$/, /^directory$/, /^agreements$/, /^agreements\/generate$/, /^users$/, /^backups$/, /^backups\/restore$/, /^license\/activate$/, /^license\/refresh$/, /^license\/connect\/start$/],
  PATCH: [new RegExp(`^tasks/${ID}$`), new RegExp(`^appointments/${ID}$`), new RegExp(`^templates/${ID}$`), new RegExp(`^directory/${ID}$`), new RegExp(`^agreements/${ID}$`), new RegExp(`^users/${ID}$`)],
  PUT: [/^preferences\/today$/, /^invoice-numbering$/, /^proposal-policy$/, new RegExp(`^invoices/${ID}/number$`), /^security$/],
  DELETE: [new RegExp(`^tasks/${ID}$`), new RegExp(`^saved-views/${ID}$`), /^license$/],
};

async function forward(request: Request, ctx: Context) {
  const { path } = await ctx.params;
  const joined = path.join("/");
  const tenant = process.env.DEV_TENANT_ID;
  if (!tenant) return Response.json({ error: "tenant_not_configured" }, { status: 503 });
  if (!(ALLOWED[request.method] ?? []).some((r) => r.test(joined))) return Response.json({ error: "not_found" }, { status: 404 });
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== request.headers.get("host")) return Response.json({ error: "origin_mismatch" }, { status: 403 });
  const body = request.method === "DELETE" ? undefined : await request.text();
  if (body && Buffer.byteLength(body) > (joined === "receipts/import" ? 1200000 : 64 * 1024)) return Response.json({ error: "too_large" }, { status: 413 });
  const headers: Record<string, string> = (await apiHeaders());
  if (!body) delete headers["content-type"];
  try {
    const res = await fetch(`${base}/v1/tenants/${tenant}/${joined}`, { method: request.method, headers, body: body || (request.method === "DELETE" ? undefined : "{}"), cache: "no-store" });
    return new Response(await res.text(), { status: res.status, headers: { "content-type": "application/json" } });
  } catch {
    return Response.json({ error: "api_unavailable" }, { status: 502 });
  }
}
export const POST = forward;
export const PATCH = forward;
export const PUT = forward;
export const DELETE = forward;
