import { describe, it, expect } from "vitest";
import { nextJobStatus } from "./transitions.js";

describe("job transitions", () => {
  it("schedules from unscheduled", () => {
    expect(nextJobStatus("unscheduled", "schedule")).toBe("scheduled");
  });

  it("completes from on_site", () => {
    expect(nextJobStatus("on_site", "complete")).toBe("completed");
  });

  it("rejects invalid transition", () => {
    expect(nextJobStatus("unscheduled", "complete")).toBeNull();
  });
});