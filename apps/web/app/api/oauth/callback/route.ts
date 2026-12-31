import { apiHeaders } from "@/lib/api-mutate";
const base = process.env.API_URL ?? "http://127.0.0.1:3001";

/** Loopback redirect target for Google and Microsoft sign-in. Tokens never reach the browser. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const back = (query: string) => Response.redirect(new URL(`/settings/email?${query}`, url), 303);
  const tenant = process.env.DEV_TENANT_ID;
  const state = url.searchParams.get("state");
  const code = url.searchParams.get("code");
  if (url.searchParams.get("error")) return back("error=" + encodeURIComponent(url.searchParams.get("error") === "access_denied" ? "Sign-in was cancelled." : "The provider did not complete sign-in."));
  if (!tenant || !state || !code) return back("error=" + encodeURIComponent("Sign-in response was incomplete."));
  try {
    const res = await fetch(`${base}/v1/tenants/${tenant}/mail-accounts/oauth/complete`, { method: "POST", headers: (await apiHeaders("admin")), body: JSON.stringify({ state, code }), cache: "no-store" });
    const body = (await res.json().catch(() => ({}))) as { message?: string; account?: { address: string } };
    if (!res.ok) return back("error=" + encodeURIComponent(body.message ?? "Sign-in could not be completed."));
    return back("connected=" + encodeURIComponent(body.account?.address ?? ""));
  } catch {
    return back("error=" + encodeURIComponent("Sinkur could not reach its local service."));
  }
}
