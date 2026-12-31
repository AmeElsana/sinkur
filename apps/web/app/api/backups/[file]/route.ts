import { identityHeaders } from "@/lib/session";

/** Streams a backup file so it can be saved to a USB drive or another computer. */
export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const tenant = process.env.DEV_TENANT_ID;
  if (!tenant || !/^[\w.-]+\.sinkurbackup$/.test(file)) return Response.json({ error: "not_found" }, { status: 404 });
  const res = await fetch(`${process.env.API_URL ?? "http://127.0.0.1:3001"}/v1/tenants/${tenant}/backups/${encodeURIComponent(file)}/download`, { headers: await identityHeaders("admin"), cache: "no-store" });
  if (!res.ok || !res.body) return Response.json({ error: "not_found" }, { status: res.status === 403 ? 403 : 404 });
  return new Response(res.body, { headers: { "content-type": "application/octet-stream", "content-disposition": `attachment; filename="${file}"` } });
}
