import { cookies, headers } from "next/headers";

export const SESSION_COOKIE = "sinkur_session";
export type DevRole = "dispatcher" | "technician" | "admin";

function devIdentity(role: DevRole) {
  const clerkUserId =
    role === "technician"
      ? (process.env.DEV_TECHNICIAN_CLERK_USER_ID ?? "tech_pilot_1")
      : (process.env.DEV_CLERK_USER_ID ?? "user_bootstrap_admin");
  return { "x-clerk-user-id": clerkUserId, "x-role": role };
}

/**
 * Who is asking, for calls to the API.
 * - A signed-in session is always sent when present.
 * - The development identity is used only when local accounts are not required.
 * - The browser's address comes from server.mjs, which sets it from the socket and discards any value the browser sent.
 */
export async function identityHeaders(role: DevRole = "dispatcher"): Promise<Record<string, string>> {
  const [jar, h] = await Promise.all([cookies(), headers()]);
  const token = jar.get(SESSION_COOKIE)?.value;
  const base: Record<string, string> = { "x-sinkur-client-ip": h.get("x-sinkur-client-ip") ?? "127.0.0.1" };
  if (token) return { ...base, "x-sinkur-session": token };
  if (process.env.SINKUR_AUTH_MODE === "local") return base;
  return { ...base, ...devIdentity(role) };
}

export const cookieOptions = (expires: Date) => ({
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.SINKUR_COOKIE_SECURE === "1",
  path: "/",
  expires,
});
