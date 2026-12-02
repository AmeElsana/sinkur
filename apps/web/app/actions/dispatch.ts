"use server";

import { revalidatePath } from "next/cache";
import { apiPost } from "@/lib/api-mutate";

const tenantId = process.env.DEV_TENANT_ID;

export async function createEstimateDraft(formData: FormData) {
  if (!tenantId) throw new Error("DEV_TENANT_ID missing");

  const name = String(formData.get("name") ?? "").trim();
  const line1 = String(formData.get("line1") ?? "").trim();
  const city = String(formData.get("city") ?? "").trim();
  const state = String(formData.get("state") ?? "").trim();
  const postal = String(formData.get("postal") ?? "").trim();
  const totalDollars = Number(formData.get("totalDollars") ?? 0);
  const totalCents = Math.max(0, Math.round(totalDollars * 100));

  const customer = await apiPost<{ id: string; defaultPropertyId: string | null }>(
    `/v1/tenants/${tenantId}/customers`,
    {
      name,
      property: { line1, city, state, postal },
    },
    { idempotency: false },
  );

  const opened = await apiPost<{ estimateId: string }>(`/v1/tenants/${tenantId}/estimates`, {
    customerId: customer.id,
    propertyId: customer.defaultPropertyId ?? undefined,
    totalCents,
  });

  revalidatePath("/queue");
  revalidatePath("/customers");
  return opened.estimateId;
}

export async function sendEstimate(estimateId: string) {
  if (!tenantId) throw new Error("DEV_TENANT_ID missing");
  await apiPost(`/v1/tenants/${tenantId}/estimates/${estimateId}/send`, {});
  revalidatePath(`/estimates/${estimateId}`);
}

export async function approveEstimate(estimateId: string) {
  if (!tenantId) throw new Error("DEV_TENANT_ID missing");
  const result = await apiPost<{ jobId: string }>(
    `/v1/tenants/${tenantId}/estimates/${estimateId}/approve`,
    {},
  );
  revalidatePath(`/estimates/${estimateId}`);
  revalidatePath("/queue");
  return result.jobId;
}

export async function createFollowOnJob(
  predecessorJobId: string,
  customerId: string,
  propertyId?: string | null,
) {
  if (!tenantId) throw new Error("DEV_TENANT_ID missing");

  const job = await apiPost<{ id: string }>(`/v1/tenants/${tenantId}/jobs`, {
    customerId,
    propertyId: propertyId ?? undefined,
    type: "service_call",
    predecessorJobId,
  });
  revalidatePath(`/jobs/${predecessorJobId}`);
  revalidatePath("/queue");
  return job.id;
}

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

export async function scheduleJob(jobId: string, technicianClerkUserId: string, scheduledAt?: string) {
  if (!tenantId) throw new Error("DEV_TENANT_ID missing");

  await apiPost(`/v1/tenants/${tenantId}/jobs/${jobId}/schedule`, {
    technicianClerkUserId,
    scheduledAt,
  });
  revalidatePath("/");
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
