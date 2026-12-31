import { redirect } from "next/navigation";
import { identityHeaders, type DevRole } from "./session";
const API_URL = process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

/** @deprecated use identityHeaders; kept for callers that still import it. */
export async function devAuthHeaders(role: DevRole = "dispatcher") {
  return identityHeaders(role);
}

export async function apiGet<T>(
  path: string,
  role: "dispatcher" | "technician" | "admin" = "dispatcher",
): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    headers: await identityHeaders(role),
    cache: "no-store",
  });
  // An expired or missing session sends the person to sign in.
  if (res.status === 401) redirect("/login");
  if (!res.ok) {
    throw new Error(`API ${res.status}: ${path}`);
  }
  return res.json() as Promise<T>;
}