import { randomUUID } from "node:crypto";

const API_URL = process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:3001";

export class ApiClientError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

export function apiHeaders(role: "dispatcher" | "technician" | "admin" = "dispatcher") {
  const clerkUserId =
    role === "technician"
      ? (process.env.DEV_TECHNICIAN_CLERK_USER_ID ?? "tech_pilot_1")
      : (process.env.DEV_CLERK_USER_ID ?? "user_bootstrap_admin");
  return {
    "content-type": "application/json",
    "x-clerk-user-id": clerkUserId,
    "x-role": role,
  };
}

export async function apiPatch<T>(
  path: string,
  body: unknown,
  options?: { role?: "dispatcher" | "technician" | "admin" },
): Promise<T> {
  const headers: Record<string, string> = {
    ...apiHeaders(options?.role ?? "dispatcher"),
    "content-type": "application/json",
  };
  const res = await fetch(`${API_URL}${path}`, {
    method: "PATCH",
    headers,
    body: JSON.stringify(body),
    cache: "no-store",
  });
  if (!res.ok) {
    let message = await res.text();
    let code: string | undefined;
    try {
      const parsed = JSON.parse(message) as { error?: string; message?: string };
      code = parsed.error;
      message = parsed.message ?? parsed.error ?? message;
    } catch {
      /* plain text */
    }
    throw new ApiClientError(message, res.status, code);
  }
  return res.json() as Promise<T>;
}

export async function apiPost<T>(
  path: string,
  body: unknown,
  options?: { idempotency?: boolean; role?: "dispatcher" | "technician" | "admin" },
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
    let message = await res.text();
    let code: string | undefined;
    try {
      const parsed = JSON.parse(message) as { error?: string; message?: string };
      code = parsed.error;
      message = parsed.message ?? parsed.error ?? message;
    } catch {
      /* plain text */
    }
    throw new ApiClientError(message, res.status, code);
  }
  return res.json() as Promise<T>;
}