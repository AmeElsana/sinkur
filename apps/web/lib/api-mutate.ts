import { randomUUID } from "node:crypto";
import { identityHeaders, type DevRole } from "./session";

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

export async function apiHeaders(role: DevRole = "dispatcher"): Promise<Record<string, string>> {
  return { "content-type": "application/json", ...(await identityHeaders(role)) };
}

export async function apiPatch<T>(
  path: string,
  body: unknown,
  options?: { role?: "dispatcher" | "technician" | "admin" },
): Promise<T> {
  const headers: Record<string, string> = {
    ...(await apiHeaders(options?.role ?? "dispatcher")),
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
    ...(await apiHeaders(options?.role ?? "dispatcher")),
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