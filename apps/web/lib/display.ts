const STATUS_LABELS: Record<string, string> = {
  unscheduled: "Unscheduled",
  scheduled: "Scheduled",
  en_route: "En route",
  on_site: "On site",
  on_hold: "On hold",
  completed: "Completed",
  canceled: "Canceled",
  draft: "Draft",
  issued: "Issued",
  partially_paid: "Partially paid",
  paid: "Paid",
  sent: "Sent",
  approved: "Approved",
};

const EVENT_LABELS: Record<string, string> = {
  customer_created: "Customer created",
  job_opened: "Job opened",
  job_schedule: "Scheduled",
  job_en_route: "En route",
  job_on_site: "On site",
  job_complete: "Completed",
  job_cancel: "Canceled",
  scope_declined: "Scope declined",
  invoice_draft_created: "Invoice drafted",
  invoice_issued: "Invoice issued",
  estimate_approved_job_opened: "Estimate approved · job opened",
  estimate_drafted: "Estimate drafted",
  estimate_sent: "Estimate sent",
  customer_updated: "Customer updated",
  property_added: "Property added",
  customer_note: "Note",
};

export function shortId(id: string, len = 8): string {
  return id.slice(0, len);
}

export function formatStatus(status: string): string {
  return STATUS_LABELS[status] ?? status.replaceAll("_", " ");
}

export function formatEventType(type: string): string {
  return EVENT_LABELS[type] ?? type.replaceAll("_", " ");
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function statusBadgeClass(status: string): string {
  if (status === "completed" || status === "issued" || status === "paid") return "badge badge--success";
  if (status === "partially_paid") return "badge badge--warning";
  if (status === "on_hold" || status === "draft") return "badge badge--warning";
  if (status === "canceled") return "badge badge--danger";
  return "badge";
}

export function formatMoney(cents: number): string {
  return new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" }).format(
    cents / 100,
  );
}