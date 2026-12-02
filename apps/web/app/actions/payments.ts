"use server";

import { revalidatePath } from "next/cache";
import { ApiClientError, apiPost } from "@/lib/api-mutate";

const tenantId = process.env.DEV_TENANT_ID;

export type CollectCashResult =
  | { ok: true; paymentId: string }
  | { ok: false; message: string; code?: string };

export async function collectCashPayment(
  invoiceId: string,
  formData: FormData,
  role: "dispatcher" | "technician" = "dispatcher",
): Promise<CollectCashResult> {
  if (!tenantId) return { ok: false, message: "DEV_TENANT_ID missing" };

  const receiptReference = String(formData.get("receiptReference") ?? "").trim();
  const dollars = Number(formData.get("amountDollars") ?? 0);
  const amountCents = Math.max(0, Math.round(dollars * 100));

  if (!receiptReference) {
    return { ok: false, message: "Receipt reference is required." };
  }

  try {
    const result = await apiPost<{ paymentId: string }>(
      `/v1/tenants/${tenantId}/payments`,
      {
        invoiceId,
        method: "cash",
        receiptReference,
        amountCents: amountCents > 0 ? amountCents : undefined,
      },
      { role },
    );
    revalidatePath(`/invoices/${invoiceId}`);
    revalidatePath(`/jobs`);
    return { ok: true, paymentId: result.paymentId };
  } catch (e) {
    if (e instanceof ApiClientError) {
      return {
        ok: false,
        message: userPaymentMessage(e),
        code: e.code,
      };
    }
    return { ok: false, message: e instanceof Error ? e.message : "Payment failed" };
  }
}

export async function reconcileOrphanPayment(
  invoiceId: string,
  formData: FormData,
): Promise<CollectCashResult> {
  if (!tenantId) return { ok: false, message: "DEV_TENANT_ID missing" };

  const processorReference = String(formData.get("processorReference") ?? "").trim();
  if (!processorReference) {
    return { ok: false, message: "Processor reference is required." };
  }

  try {
    const result = await apiPost<{ paymentId: string }>(
      `/v1/tenants/${tenantId}/payments/reconcile`,
      { invoiceId, processorReference },
      { role: "admin" },
    );
    revalidatePath(`/invoices/${invoiceId}`);
    return { ok: true, paymentId: result.paymentId };
  } catch (e) {
    if (e instanceof ApiClientError) {
      return { ok: false, message: userPaymentMessage(e), code: e.code };
    }
    return { ok: false, message: e instanceof Error ? e.message : "Reconcile failed" };
  }
}

export type CardIntentResult =
  | { ok: true; clientSecret: string; processorReference: string }
  | { ok: false; message: string };

export async function startCardPaymentIntent(
  invoiceId: string,
  amountCents?: number,
): Promise<CardIntentResult> {
  if (!tenantId) return { ok: false, message: "DEV_TENANT_ID missing" };
  try {
    const result = await apiPost<{
      clientSecret: string;
      processorReference: string;
    }>(
      `/v1/tenants/${tenantId}/payments`,
      {
        invoiceId,
        method: "card",
        amountCents,
      },
      { role: "dispatcher" },
    );
    if (!result.clientSecret) {
      return { ok: false, message: "No client secret returned from API." };
    }
    return {
      ok: true,
      clientSecret: result.clientSecret,
      processorReference: result.processorReference,
    };
  } catch (e) {
    if (e instanceof ApiClientError && e.code === "stripe_not_configured") {
      return { ok: false, message: "Add STRIPE_SECRET_KEY to .env for card payments." };
    }
    if (e instanceof ApiClientError) {
      return { ok: false, message: userPaymentMessage(e), };
    }
    return { ok: false, message: e instanceof Error ? e.message : "Card intent failed" };
  }
}

function userPaymentMessage(e: ApiClientError): string {
  if (e.code === "duplicate_receipt") {
    return "Duplicate receipt — this cash reference was already recorded.";
  }
  if (e.code === "reconcile_required") {
    return "Reconcile the orphan card settlement before collecting again.";
  }
  return e.message;
}