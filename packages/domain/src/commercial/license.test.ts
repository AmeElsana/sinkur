import { describe, it, expect } from "vitest";
import { licenseStatus, seatAvailable, validPayload, type LicensePayload } from "./license.js";

const DAY = 86400_000;
const start = new Date("2027-01-01T00:00:00Z");
const lic = (over: Partial<LicensePayload> = {}): LicensePayload => ({ v: 1, licenseId: "L1", accountEmail: "owner@fictional.example", plan: "starter", seats: 3, features: ["lan"], issuedAt: "2027-01-01T00:00:00Z", expiresAt: "2027-12-31T23:59:59Z", graceDays: 14, installationId: null, ...over });

describe("licensing", () => {
  it("runs a 30-day trial with full features, warning in the last week", () => {
    const s = licenseStatus(null, start, start.getTime() + 1 * DAY);
    expect(s).toMatchObject({ state: "trial", seats: 5, daysLeft: 29, notice: "info" });
    expect(s.features).toContain("lan");
    expect(licenseStatus(null, start, start.getTime() + 25 * DAY).notice).toBe("warning");
    expect(licenseStatus(null, start, start.getTime() + 30 * DAY).state).toBe("trial_ended");
  });
  it("keeps everything working through the grace period, then lapses without removing access to records", () => {
    const expires = Date.parse("2027-12-31T23:59:59Z");
    expect(licenseStatus(lic(), start, expires).state).toBe("active");
    const g = licenseStatus(lic(), start, expires + 1000);
    expect(g).toMatchObject({ state: "grace", seats: 3, features: ["lan"], daysLeft: 14 });
    expect(licenseStatus(lic(), start, expires + 14 * DAY).state).toBe("grace");
    const l = licenseStatus(lic(), start, expires + 14 * DAY + 1000);
    expect(l).toMatchObject({ state: "lapsed", seats: 0, features: [] });
    expect(l.message).toMatch(/records stay available/);
  });
  it("counts seats against active accounts only", () => {
    const s = licenseStatus(lic({ seats: 3 }), start, start.getTime());
    expect(seatAvailable(s, 2)).toBe(true);
    expect(seatAvailable(s, 3)).toBe(false);
  });
  it("validates payloads strictly", () => {
    expect(validPayload(lic())).toBe(true);
    expect(validPayload({ ...lic(), seats: 0 })).toBe(false);
    expect(validPayload({ ...lic(), plan: "enterprise" })).toBe(false);
    expect(validPayload({ ...lic(), expiresAt: "soon" })).toBe(false);
    expect(validPayload({ ...lic(), v: 2 })).toBe(false);
  });
});
