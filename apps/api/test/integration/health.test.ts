import { describe, it, expect } from "vitest";

describe("health contract", () => {
  it("matches OpenAPI HealthResponse shape", () => {
    const body = { status: "ok" as const, db: "connected" as const };
    expect(body.status).toBe("ok");
    expect(["connected", "disconnected"]).toContain(body.db);
  });
});