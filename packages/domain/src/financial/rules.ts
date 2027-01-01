/** Invoice numbers: "<prefix><number padded to width>". */
export function formatInvoiceNumber(prefix: string, n: number, padding: number): string {
  return prefix + String(n).padStart(padding, "0");
}

/** Manual numbers are kept exactly as typed (trimmed), within a safe character set. */
export function validManualNumber(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim();
  return /^[A-Za-z0-9][A-Za-z0-9\-_/.#]{0,29}$/.test(v) ? v : null;
}

export type ProposalPolicy = { thresholdCents: number | null; mode: "off" | "warn" | "require" };
export type ProposalCheck = { required: boolean; blocked: boolean; valueCents: number; thresholdCents: number | null; message: string | null };

/**
 * A proposal is required when the job's value is strictly greater than the threshold (for example, more than $350.00).
 * The value is the larger of the estimate or scope total and everything invoiced on the job, so splitting work into
 * partial invoices that are each under the threshold does not avoid the requirement.
 */
export function proposalCheck(policy: ProposalPolicy, input: { estimateCents: number; invoicedCents: number; hasApprovedProposal: boolean }): ProposalCheck {
  const valueCents = Math.max(input.estimateCents, input.invoicedCents);
  if (policy.mode === "off" || policy.thresholdCents === null) return { required: false, blocked: false, valueCents, thresholdCents: policy.thresholdCents, message: null };
  const required = valueCents > policy.thresholdCents;
  const missing = required && !input.hasApprovedProposal;
  const dollars = (c: number) => (c / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
  return {
    required, valueCents, thresholdCents: policy.thresholdCents,
    blocked: missing && policy.mode === "require",
    message: missing ? `This job is worth ${dollars(valueCents)}, which is over your ${dollars(policy.thresholdCents)} proposal threshold, and has no approved proposal.` : null,
  };
}

export type Frequency = "weekly" | "monthly" | "quarterly" | "yearly";
export type Schedule = { frequency: Frequency; interval: number; anchor: string };
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const parse = (d: string) => { const [y, m, day] = d.split("-").map(Number); return { y: y!, m: m!, d: day! }; };
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

export function validSchedule(v: unknown): Schedule | null {
  if (!v || typeof v !== "object") return null;
  const s = v as Record<string, unknown>;
  if (!["weekly", "monthly", "quarterly", "yearly"].includes(s.frequency as string)) return null;
  const interval = Number(s.interval ?? 1);
  if (!Number.isInteger(interval) || interval < 1 || interval > 52) return null;
  if (typeof s.anchor !== "string" || !ISO.test(s.anchor) || !Number.isFinite(Date.parse(s.anchor))) return null;
  return { frequency: s.frequency as Frequency, interval, anchor: s.anchor };
}

/** The n-th occurrence of a schedule. Month-based schedules keep the anchor day, clamped to the end of short months. */
export function nthOccurrence(s: Schedule, n: number): string {
  const a = parse(s.anchor);
  if (s.frequency === "weekly") return new Date(Date.UTC(a.y, a.m - 1, a.d + n * 7 * s.interval)).toISOString().slice(0, 10);
  const months = n * s.interval * (s.frequency === "monthly" ? 1 : s.frequency === "quarterly" ? 3 : 12);
  const total = a.m - 1 + months;
  const y = a.y + Math.floor(total / 12), m = (total % 12) + 1;
  return iso(y, m, Math.min(a.d, daysIn(y, m)));
}

/** Occurrences within [from, to] that also fall within the agreement's start and end dates. */
export function occurrences(s: Schedule, window: { from: string; to: string }, bounds: { startsOn: string; endsOn: string | null }, limit = 400): string[] {
  const out: string[] = [];
  for (let n = 0; n < 5000 && out.length < limit; n++) {
    const d = nthOccurrence(s, n);
    if (d > window.to || (bounds.endsOn && d > bounds.endsOn)) break;
    if (d >= window.from && d >= bounds.startsOn) out.push(d);
  }
  return out;
}
