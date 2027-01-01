import { identityHeaders } from "@/lib/session";

/** Return address for Sinkur account sign-in at the publisher's portal. Finishes activation, then shows the license page. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const tenant = process.env.DEV_TENANT_ID;
  const back = (q: string) => Response.redirect(new URL(`/settings/license?${q}`, url.origin), 303);
  if (url.searchParams.get("error")) return back("signin=cancelled");
  if (!tenant || !code || !state) return back("signin=failed");
  const res = await fetch(`${process.env.API_URL ?? "http://127.0.0.1:3001"}/v1/tenants/${tenant}/license/connect/complete`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(await identityHeaders("admin")) },
    body: JSON.stringify({ code, state }),
    cache: "no-store",
  }).catch(() => null);
  return back(res?.ok ? "signin=ok" : "signin=failed");
}
