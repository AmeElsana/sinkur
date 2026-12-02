"use server";

import { revalidatePath } from "next/cache";
import { apiPatch, apiPost } from "@/lib/api-mutate";

const tenantId = process.env.DEV_TENANT_ID;

export async function updateCustomer(customerId: string, formData: FormData) {
  if (!tenantId) throw new Error("DEV_TENANT_ID missing");

  const name = String(formData.get("name") ?? "").trim();
  const emailRaw = String(formData.get("email") ?? "").trim();
  const phonesRaw = String(formData.get("phones") ?? "").trim();
  const phones = phonesRaw
    ? phonesRaw
        .split(",")
        .map((p) => p.trim())
        .filter(Boolean)
    : [];

  await apiPatch(`/v1/tenants/${tenantId}/customers/${customerId}`, {
    name: name || undefined,
    email: emailRaw || null,
    phones,
  });
  revalidatePath(`/customers/${customerId}`);
  revalidatePath("/customers");
}

export async function addCustomerProperty(customerId: string, formData: FormData) {
  if (!tenantId) throw new Error("DEV_TENANT_ID missing");

  await apiPost(`/v1/tenants/${tenantId}/customers/${customerId}/properties`, {
    line1: String(formData.get("line1") ?? "").trim(),
    city: String(formData.get("city") ?? "").trim(),
    state: String(formData.get("state") ?? "").trim(),
    postal: String(formData.get("postal") ?? "").trim(),
  });
  revalidatePath(`/customers/${customerId}`);
}

export async function addCustomerNote(customerId: string, formData: FormData) {
  if (!tenantId) throw new Error("DEV_TENANT_ID missing");
  const text = String(formData.get("text") ?? "").trim();
  if (!text) return;

  await apiPost(`/v1/tenants/${tenantId}/customers/${customerId}/notes`, { text });
  revalidatePath(`/customers/${customerId}`);
}