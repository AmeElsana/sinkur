export const JOB_STATUSES = [
  "unscheduled",
  "scheduled",
  "en_route",
  "on_site",
  "on_hold",
  "completed",
  "canceled",
] as const;

export type JobStatus = (typeof JOB_STATUSES)[number];

export type JobTransition =
  | "schedule"
  | "en_route"
  | "on_site"
  | "hold"
  | "complete"
  | "cancel"
  | "release_schedule"
  | "resume_on_site";