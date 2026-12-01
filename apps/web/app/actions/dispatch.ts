"use server";

import { revalidatePath } from "next/cache";
import { apiPost } from "@/lib/api-mutate";

const tenantId = process.env.DEV_TENANT_ID;

export async function createCustomerAndJob(formData: FormData) {
  if (!tenantId) throw new Error("DEV_TENANT_ID missing");

  const name = String(formData.get("name") ?? "").trim();
  const line1 = String(formData.get("line1") ?? "").trim();
  const city = String(formData.get("city") ?? "").trim();
  const state = String(formData.get("state") ?? "").trim();
  const postal = String(formData.get("postal") ?? "").trim();

  const customer = await apiPost<{ id: string; defaultPropertyId: string | null }>(
    `/v1/tenants/${tenantId}/customers`,
    {
      name,
      property: { line1, city, state, postal },
    },
    { idempotency: false },
  );

  const job = await apiPost<{ id: string }>(`/v1/tenants/${tenantId}/jobs`, {
    customerId: customer.id,
    propertyId: customer.defaultPropertyId ?? undefined,
    type: "service_call",
  });

  revalidatePath("/queue");
  return job.id;
}

export async function transitionJob(
  jobId: string,
  transition: string,
  role: "dispatcher" | "technician" = "dispatcher",
) {
  if (!tenantId) throw new Error("DEV_TENANT_ID missing");

  await apiPost(
    `/v1/tenants/${tenantId}/jobs/${jobId}/transitions`,
    { transition },
    { role },
  );
  revalidatePath(`/jobs/${jobId}`);
  revalidatePath("/queue");
}

export async function scheduleJob(jobId: string, technicianClerkUserId: string) {
  if (!tenantId) throw new Error("DEV_TENANT_ID missing");

  await apiPost(`/v1/tenants/${tenantId}/jobs/${jobId}/schedule`, {
    technicianClerkUserId,
  });
  revalidatePath(`/jobs/${jobId}`);
  revalidatePath("/queue");
  revalidatePath("/my-jobs");
}

export async function declineScope(
  jobId: string,
  description: string,
  reason: string,
) {
  if (!tenantId) throw new Error("DEV_TENANT_ID missing");

  await apiPost(`/v1/tenants/${tenantId}/jobs/${jobId}/decline-additional-scope`, {
    lines: [{ description, reason }],
  });
  revalidatePath(`/jobs/${jobId}`);
}

export async function createInvoiceDraft(jobId: string) {
  if (!tenantId) throw new Error("DEV_TENANT_ID missing");

  return apiPost<{ id: string }>(`/v1/tenants/${tenantId}/invoices/draft`, { jobId });
}

export async function issueInvoice(invoiceId: string) {
  if (!tenantId) throw new Error("DEV_TENANT_ID missing");

  await apiPost(`/v1/tenants/${tenantId}/invoices/${invoiceId}/issue`, {});
  revalidatePath(`/invoices/${invoiceId}`);
}