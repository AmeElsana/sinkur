export const dateOnly = (date: Date) => date.toISOString().slice(0, 10);
export function isDateOnly(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s) || s.startsWith("0000")) return false;
  const t = Date.parse(s);
  return Number.isFinite(t) && dateOnly(new Date(t)) === s;
}
export function invoiceRecoveryState(total: number, priorPaid: number, paid: number, due: string | null, verified: boolean, asOf: string) {
  const balanceCents = Math.max(0, total - priorPaid - paid);
  return { balanceCents, state: !verified || !due ? "due_date_unknown" as const : due < asOf ? "overdue" as const : "outstanding" as const };
}
export function estimateRecoveryState(sentAt: Date | null, lastFollowedUpAt: Date | null, now: Date, thresholdDays: number) {
  if (!sentAt && !lastFollowedUpAt) return { state: "sent_date_unknown" as const, ageDays: null };
  const last = lastFollowedUpAt && (!sentAt || lastFollowedUpAt > sentAt) ? lastFollowedUpAt : sentAt!;
  const ageDays = Math.max(0, Math.floor((now.getTime() - last.getTime()) / 86400000));
  return { state: ageDays >= thresholdDays ? "follow_up_due" as const : "recent" as const, ageDays };
}
