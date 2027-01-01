import { describe, expect, it } from "vitest";
import { tradeKeywords, isTradeId, TRADES } from "@sinkur/domain";
import { validateProfile } from "../../src/routes/v1/business-profile.js";
import { isEmergencyText, sortReview, type ReviewItem } from "../../src/lib/review-queue.js";

describe("business profile validation", () => {
  const ok = { businessName: "  Fictional Remodeling Co ", trades: ["remodeling", "painting", "remodeling"], teamSize: "6-15", email: "Office@Example.test" };
  it("accepts multiple trades, trims the name, deduplicates trades and lowercases email", () => {
    const r = validateProfile(ok);
    expect("value" in r && r.value).toMatchObject({ businessName: "Fictional Remodeling Co", trades: ["remodeling", "painting"], teamSize: "6-15", email: "office@example.test", emailSetup: "later", phone: null });
  });
  it("makes email setup optional and rejects bad input", () => {
    expect("error" in validateProfile({ ...ok, trades: [] })).toBe(true);
    expect("error" in validateProfile({ ...ok, trades: ["astronaut"] })).toBe(true);
    expect("error" in validateProfile({ ...ok, teamSize: "12" })).toBe(true);
    expect("error" in validateProfile({ ...ok, businessName: " " })).toBe(true);
    expect("error" in validateProfile({ ...ok, email: "not-an-email" })).toBe(true);
    const connect = validateProfile({ ...ok, emailSetup: "connect", email: "" });
    expect("value" in connect && connect.value.emailSetup).toBe("connect");
  });
});

describe("trade catalog", () => {
  it("has unique ids and returns phrase keywords before words", () => {
    expect(new Set(TRADES.map((t) => t.id)).size).toBe(TRADES.length);
    expect(isTradeId("hvac")).toBe(true);
    const k = tradeKeywords(["plumbing"]);
    expect(k.indexOf("water heater")).toBeLessThan(k.indexOf("leak"));
    expect(k).not.toContain("furnace");
  });
});

describe("review queue ordering", () => {
  const item = (id: string, priority: ReviewItem["priority"], at: string | null): ReviewItem => ({ id, priority, at, source: "document", title: id, reason: "", detail: null, href: "/" });
  it("sorts urgent first, then newest", () => {
    const sorted = sortReview([item("a", "normal", "2026-01-03"), item("b", "urgent", "2026-01-01"), item("c", "high", null), item("d", "normal", "2026-01-05")]);
    expect(sorted.map((i) => i.id)).toEqual(["b", "c", "d", "a"]);
  });
  it("flags emergencies from wording", () => {
    expect(isEmergencyText("Tenant reports active leak from ceiling")).toBe(true);
    expect(isEmergencyText("NO HEAT in unit 4B")).toBe(true);
    expect(isEmergencyText("Please paint the hallway next month")).toBe(false);
  });
});
