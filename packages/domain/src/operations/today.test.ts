import { describe, it, expect } from "vitest";
import { normalizeModules, sortTasks, todayPreset, TODAY_MODULES } from "./today.js";

describe("Today presets", () => {
  it("puts review first for emergency trades and tasks first for project trades", () => {
    expect(todayPreset(["plumbing"]).slice(0, 3).map((m) => m.id)).toEqual(["briefing", "review", "schedule"]);
    expect(todayPreset(["painting"]).slice(0, 2).map((m) => m.id)).toEqual(["briefing", "tasks"]);
    expect(todayPreset([]).length).toBe(TODAY_MODULES.length);
  });
  it("repairs stored layouts", () => {
    const fixed = normalizeModules([{ id: "tasks", hidden: true }, { id: "bogus" }, { id: "tasks" }, "x"], todayPreset([]));
    expect(fixed[0]).toEqual({ id: "tasks", hidden: true });
    expect(fixed.length).toBe(TODAY_MODULES.length);
    expect(normalizeModules(null, todayPreset(["hvac"]))).toEqual(todayPreset(["hvac"]));
  });
});

describe("task ordering", () => {
  it("keeps completed tasks below open ones", () => {
    const rows = [
      { id: "done-old", status: "done", dueOn: null, completedAt: "2026-01-01T00:00:00Z", createdAt: "2026-01-01T00:00:00Z" },
      { id: "open-undated", status: "open", dueOn: null, completedAt: null, createdAt: "2026-01-01T00:00:00Z" },
      { id: "done-new", status: "done", dueOn: "2026-01-01", completedAt: "2026-02-01T00:00:00Z", createdAt: "2026-01-01T00:00:00Z" },
      { id: "open-soon", status: "open", dueOn: "2026-01-05", completedAt: null, createdAt: "2026-01-02T00:00:00Z" },
      { id: "open-overdue", status: "open", dueOn: "2025-12-30", completedAt: null, createdAt: "2026-01-03T00:00:00Z" },
    ];
    expect(sortTasks(rows).map((r) => r.id)).toEqual(["open-overdue", "open-soon", "open-undated", "done-new", "done-old"]);
  });
});
