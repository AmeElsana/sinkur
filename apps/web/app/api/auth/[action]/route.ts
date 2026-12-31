import { cookies } from "next/headers";
import { identityHeaders, SESSION_COOKIE, cookieOptions } from "@/lib/session";
import { isSameOrigin } from "@/lib/origin";

const API = process.env.API_URL ?? "http://127.0.0.1:3001";
const ALLOWED = new Set(["login", "bootstrap", "logout", "password"]);

/** Sign-in, first-owner setup, sign-out and password change. The session token lives only in an httpOnly cookie. */
export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  if (!ALLOWED.has(action)) return Response.json({ error: "not_found" }, { status: 404 });
  if (!isSameOrigin(request)) return Response.json({ error: "bad_origin" }, { status: 403 });
  const tenant = process.env.DEV_TENANT_ID;
  if (!tenant) return Response.json({ error: "not_configured", message: "Sinkur is not set up yet." }, { status: 503 });
  const body = await request.text();
  if (body.length > 4096) return Response.json({ error: "too_large" }, { status: 413 });
  const res = await fetch(`${API}/v1/tenants/${tenant}/auth/${action}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(await identityHeaders()), "user-agent": request.headers.get("user-agent") ?? "" },
    body: body || "{}",
    cache: "no-store",
  }).catch(() => null);
  if (!res) return Response.json({ error: "api_unavailable", message: "Sinkur's background service is not responding." }, { status: 503 });
  const data = (await res.json().catch(() => ({}))) as { token?: string; expiresAt?: string; user?: unknown };
  const jar = await cookies();
  if (action === "logout") jar.delete(SESSION_COOKIE);
  if (res.ok && data.token && data.expiresAt) {
    jar.set(SESSION_COOKIE, data.token, cookieOptions(new Date(data.expiresAt)));
    return Response.json({ user: data.user }, { status: res.status });
  }
  return Response.json(data, { status: res.status });
}
