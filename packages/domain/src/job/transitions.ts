import type { JobStatus, JobTransition } from "./status.js";

const MVP_TRANSITIONS: Record<
  JobTransition,
  { from: JobStatus[]; to: JobStatus }
> = {
  schedule: { from: ["unscheduled"], to: "scheduled" },
  release_schedule: { from: ["scheduled"], to: "unscheduled" },
  en_route: { from: ["scheduled"], to: "en_route" },
  on_site: { from: ["scheduled", "en_route"], to: "on_site" },
  hold: { from: ["on_site", "en_route"], to: "on_hold" },
  resume_on_site: { from: ["on_hold"], to: "on_site" },
  complete: { from: ["on_site"], to: "completed" },
  cancel: {
    from: ["unscheduled", "scheduled", "en_route", "on_site", "on_hold"],
    to: "canceled",
  },
};

export const TECHNICIAN_TRANSITIONS = new Set<JobTransition>([
  "en_route",
  "on_site",
  "hold",
  "resume_on_site",
  "complete",
]);

export function nextJobStatus(
  current: JobStatus,
  transition: JobTransition,
): JobStatus | null {
  const rule = MVP_TRANSITIONS[transition];
  if (!rule.from.includes(current)) return null;
  return rule.to;
}

export function isTerminal(status: JobStatus): boolean {
  return status === "completed" || status === "canceled";
}