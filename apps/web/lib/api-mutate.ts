import { randomUUID } from "node:crypto";

const API_URL = process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:3001";

export function apiHeaders(role: "dispatcher" | "technician" = "dispatcher") {
  return {
    "content-type": "application/json",
    "x-clerk-user-id": process.env.DEV_CLERK_USER_ID ?? "user_bootstrap_admin",
    "x-role": role,
  };
}

export async function apiPost<T>(
  path: string,
  body: unknown,
  options?: { idempotency?: boolean; role?: "dispatcher" | "technician" },
): Promise<T> {
  const headers: Record<string, string> = {
    ...apiHeaders(options?.role ?? "dispatcher"),
  };
  if (options?.idempotency !== false) {
    headers["idempotency-key"] = randomUUID();
  }
  const res = await fetch(`${API_URL}${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    cache: "no-store",
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(`${res.status}: ${err}`);
  }
  return res.json() as Promise<T>;
}