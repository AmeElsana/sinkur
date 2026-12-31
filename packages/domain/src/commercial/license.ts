/** Licensing rules. Pure: the caller verifies signatures and supplies the clock. */
export const FEATURES = ["lan", "multi_mailbox", "agreements", "priority_support"] as const;
export type Feature = (typeof FEATURES)[number];
export type Plan = "trial" | "starter" | "pro";

/** Signed by the publisher. installationId binds a license to one computer when set. */
export type LicensePayload = {
  v: 1;
  licenseId: string;
  accountEmail: string;
  plan: "starter" | "pro";
  seats: number;
  features: string[];
  issuedAt: string;
  expiresAt: string;
  graceDays: number;
  installationId: string | null;
};

export const TRIAL_DAYS = 30;
export const TRIAL = { seats: 5, features: [...FEATURES] as string[] };
/** After a license or trial ends: existing accounts keep working, but no seats can be added. */
export const LAPSED = { seats: 0, features: [] as string[] };

export type LicenseState = "trial" | "active" | "grace" | "lapsed" | "trial_ended";
export type LicenseStatus = {
  state: LicenseState;
  plan: Plan | null;
  seats: number;
  features: string[];
  /** Whole days until the current state ends (trial, license or grace), when it ends. */
  daysLeft: number | null;
  endsAt: string | null;
  accountEmail: string | null;
  message: string;
  /** The UI shows a banner for these. Never blocks reading or editing records. */
  notice: "none" | "info" | "warning";
};

const DAY = 86400_000;
const daysUntil = (t: number, now: number) => Math.max(0, Math.ceil((t - now) / DAY));

export function validPayload(p: unknown): p is LicensePayload {
  if (!p || typeof p !== "object") return false;
  const o = p as Record<string, unknown>;
  return (
    o.v === 1 &&
    typeof o.licenseId === "string" &&
    typeof o.accountEmail === "string" &&
    (o.plan === "starter" || o.plan === "pro") &&
    Number.isInteger(o.seats) &&
    (o.seats as number) >= 1 &&
    (o.seats as number) <= 1000 &&
    Array.isArray(o.features) &&
    o.features.every((f) => typeof f === "string") &&
    typeof o.issuedAt === "string" &&
    !Number.isNaN(Date.parse(o.issuedAt)) &&
    typeof o.expiresAt === "string" &&
    !Number.isNaN(Date.parse(o.expiresAt)) &&
    Number.isInteger(o.graceDays) &&
    (o.graceDays as number) >= 0 &&
    (o.graceDays as number) <= 90 &&
    (o.installationId === null || typeof o.installationId === "string")
  );
}

export function licenseStatus(license: LicensePayload | null, trialStartedAt: Date, now: number): LicenseStatus {
  if (!license) {
    const end = trialStartedAt.getTime() + TRIAL_DAYS * DAY;
    if (now < end) {
      const left = Math.min(TRIAL_DAYS, daysUntil(end, now));
      return { state: "trial", plan: "trial", ...TRIAL, daysLeft: left, endsAt: new Date(end).toISOString(), accountEmail: null, message: `Free trial: ${left} day${left === 1 ? "" : "s"} left.`, notice: left <= 7 ? "warning" : "info" };
    }
    return { state: "trial_ended", plan: null, ...LAPSED, daysLeft: null, endsAt: new Date(end).toISOString(), accountEmail: null, message: "The free trial has ended. Your records stay available; add a license to add people or turn on network access.", notice: "warning" };
  }
  const expires = Date.parse(license.expiresAt);
  const graceEnd = expires + license.graceDays * DAY;
  const base = { plan: license.plan as Plan, accountEmail: license.accountEmail };
  if (now <= expires) {
    const left = daysUntil(expires, now);
    return { state: "active", ...base, seats: license.seats, features: license.features, daysLeft: left, endsAt: license.expiresAt, message: `${license.plan === "pro" ? "Pro" : "Starter"} license, ${license.seats} seat${license.seats === 1 ? "" : "s"}.`, notice: left <= 7 ? "info" : "none" };
  }
  if (now <= graceEnd) {
    const left = daysUntil(graceEnd, now);
    return { state: "grace", ...base, seats: license.seats, features: license.features, daysLeft: left, endsAt: new Date(graceEnd).toISOString(), message: `The license ended on ${license.expiresAt.slice(0, 10)}. Everything keeps working for ${left} more day${left === 1 ? "" : "s"} while it is renewed.`, notice: "warning" };
  }
  return { state: "lapsed", ...base, ...LAPSED, daysLeft: null, endsAt: new Date(graceEnd).toISOString(), message: "The license has ended. Your records stay available; renew to add people or turn on network access.", notice: "warning" };
}

/** May one more account be active? Existing accounts are never turned off by licensing. */
export function seatAvailable(status: LicenseStatus, activeAccounts: number) {
  return activeAccounts < status.seats;
}
export const hasFeature = (status: LicenseStatus, f: Feature) => status.features.includes(f);
