const API_URL = process.env.API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

export function devAuthHeaders(role: "dispatcher" | "technician" = "dispatcher") {
  return {
    "x-clerk-user-id": process.env.DEV_CLERK_USER_ID ?? "user_bootstrap_admin",
    "x-role": role,
  };
}

export async function apiGet<T>(path: string, role: "dispatcher" | "technician" = "dispatcher"): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    headers: devAuthHeaders(role),
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`API ${res.status}: ${path}`);
  }
  return res.json() as Promise<T>;
}