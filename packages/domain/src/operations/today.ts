import type { TradeId } from "../business/trades.js";

export const TODAY_MODULES = ["briefing", "review", "tasks", "schedule", "map", "followups", "inbox", "workload"] as const;
export type TodayModuleId = (typeof TODAY_MODULES)[number];
export type TodayModule = { id: TodayModuleId; hidden?: boolean };
export const TODAY_MODULE_LABELS: Record<TodayModuleId, string> = {
  briefing: "Briefing", review: "Needs review", tasks: "Tasks", schedule: "Schedule", map: "Active jobs map",
  followups: "Customer follow-ups", inbox: "Project inbox", workload: "Weekly workload",
};

/** Default module order for a business. Emergency-heavy trades see review and the schedule first; project trades see tasks first. */
export function todayPreset(trades: readonly TradeId[]): TodayModule[] {
  const emergency = trades.some((t) => ["plumbing", "hvac", "electrical", "property_maintenance", "appliance_repair"].includes(t));
  const project = trades.some((t) => ["painting", "remodeling", "general_contracting", "flooring", "roofing", "carpentry"].includes(t));
  const order: TodayModuleId[] = emergency
    ? ["briefing", "review", "schedule", "map", "tasks", "followups", "inbox", "workload"]
    : project
      ? ["briefing", "tasks", "review", "schedule", "followups", "workload", "map", "inbox"]
      : [...TODAY_MODULES];
  return order.map((id) => ({ id }));
}

/** Accept a stored layout but repair it: unknown ids are dropped, missing modules are appended (visible). */
export function normalizeModules(value: unknown, fallback: TodayModule[]): TodayModule[] {
  if (!Array.isArray(value)) return fallback;
  const seen = new Set<string>();
  const out: TodayModule[] = [];
  for (const m of value) {
    if (!m || typeof m !== "object") continue;
    const id = (m as { id?: unknown }).id;
    if (typeof id !== "string" || !(TODAY_MODULES as readonly string[]).includes(id) || seen.has(id)) continue;
    seen.add(id);
    out.push((m as { hidden?: unknown }).hidden === true ? { id: id as TodayModuleId, hidden: true } : { id: id as TodayModuleId });
  }
  for (const m of fallback) if (!seen.has(m.id)) out.push({ id: m.id });
  return out;
}

export type TaskLike = { status: string; dueOn: string | null; completedAt: string | Date | null; createdAt: string | Date };
const t = (v: string | Date | null) => (v ? new Date(v).getTime() : 0);
/** Open tasks first (overdue and soonest due first, undated last); completed tasks below, most recently completed first. */
export function sortTasks<T extends TaskLike>(tasks: T[]): T[] {
  return [...tasks].sort((a, b) => {
    if (a.status !== b.status) return a.status === "open" ? -1 : 1;
    if (a.status === "open") {
      if (a.dueOn !== b.dueOn) return !a.dueOn ? 1 : !b.dueOn ? -1 : a.dueOn < b.dueOn ? -1 : 1;
      return t(a.createdAt) - t(b.createdAt);
    }
    return t(b.completedAt) - t(a.completedAt);
  });
}
