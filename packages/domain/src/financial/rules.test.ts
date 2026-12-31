import { describe, it, expect } from "vitest";
import { formatInvoiceNumber, nthOccurrence, occurrences, proposalCheck, validManualNumber, validSchedule } from "./rules.js";

describe("invoice numbers", () => {
  it("formats and validates", () => {
    expect(formatInvoiceNumber("AB-", 42, 5)).toBe("AB-00042");
    expect(formatInvoiceNumber("", 1001, 0)).toBe("1001");
    expect(validManualNumber(" 2024-117 ")).toBe("2024-117");
    expect(validManualNumber("")).toBeNull();
    expect(validManualNumber("<script>")).toBeNull();
  });
});

describe("proposal threshold (more than $350.00)", () => {
  const policy = { thresholdCents: 35000, mode: "require" as const };
  const check = (cents: number, approved = false) => proposalCheck(policy, { estimateCents: 0, invoicedCents: cents, hasApprovedProposal: approved });
  it("treats $349.99 and $350.00 as under, $350.01 as over", () => {
    expect(check(34999).required).toBe(false);
    expect(check(35000).required).toBe(false);
    expect(check(35001)).toMatchObject({ required: true, blocked: true });
    expect(check(35001, true)).toMatchObject({ required: true, blocked: false, message: null });
  });
  it("counts the whole job, not one partial invoice", () => {
    expect(proposalCheck(policy, { estimateCents: 60000, invoicedCents: 30000, hasApprovedProposal: false }).blocked).toBe(true);
    expect(proposalCheck(policy, { estimateCents: 0, invoicedCents: 20000 + 20000, hasApprovedProposal: false }).blocked).toBe(true);
  });
  it("only warns in warn mode and does nothing when off or unset", () => {
    expect(proposalCheck({ thresholdCents: 35000, mode: "warn" }, { estimateCents: 0, invoicedCents: 50000, hasApprovedProposal: false })).toMatchObject({ required: true, blocked: false });
    expect(proposalCheck({ thresholdCents: 35000, mode: "off" }, { estimateCents: 0, invoicedCents: 50000, hasApprovedProposal: false }).required).toBe(false);
    expect(proposalCheck({ thresholdCents: null, mode: "require" }, { estimateCents: 0, invoicedCents: 50000, hasApprovedProposal: false }).required).toBe(false);
  });
});

describe("recurring schedules", () => {
  it("clamps month-end anchors and steps weeks", () => {
    const monthly = { frequency: "monthly" as const, interval: 1, anchor: "2026-01-31" };
    expect([0, 1, 2, 13].map((n) => nthOccurrence(monthly, n))).toEqual(["2026-01-31", "2026-02-28", "2026-03-31", "2027-02-28"]);
    expect(nthOccurrence({ frequency: "weekly", interval: 2, anchor: "2026-12-28" }, 1)).toBe("2027-01-11");
    expect(nthOccurrence({ frequency: "quarterly", interval: 1, anchor: "2026-11-30" }, 1)).toBe("2027-02-28");
  });
  it("keeps service and billing schedules independent within the agreement dates", () => {
    const bounds = { startsOn: "2026-01-01", endsOn: "2026-06-30" };
    const window = { from: "2026-01-01", to: "2026-12-31" };
    expect(occurrences({ frequency: "quarterly", interval: 1, anchor: "2026-01-15" }, window, bounds)).toEqual(["2026-01-15", "2026-04-15"]);
    expect(occurrences({ frequency: "monthly", interval: 1, anchor: "2026-01-01" }, window, bounds).length).toBe(6);
  });
  it("validates", () => {
    expect(validSchedule({ frequency: "monthly", interval: 1, anchor: "2026-01-01" })).toBeTruthy();
    expect(validSchedule({ frequency: "daily", interval: 1, anchor: "2026-01-01" })).toBeNull();
    expect(validSchedule({ frequency: "weekly", interval: 0, anchor: "2026-01-01" })).toBeNull();
  });
});
