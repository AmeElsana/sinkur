import { describe, it, expect } from "vitest";
import { extractRecord } from "@sinkur/domain";
import { contentFingerprint } from "../../src/lib/extract-pipeline.js";

const rec = (from: string, body: string, subject = "Leak") => extractRecord({ subject, from: { name: "Tenant", email: from }, body, sentAt: new Date("2026-03-15T14:00:00Z"), ownDomains: ["fictional-decorating.example"] });

describe("content fingerprint", () => {
  it("keeps identical wording from two different people as two requests", () => {
    const body = "Hi, the kitchen faucet is leaking at 12 Pine Court, Vienna, VA 22180. Can someone come fix it?";
    expect(contentFingerprint(rec("a@tenant.example", body), [], "a@tenant.example")).not.toBe(contentFingerprint(rec("b@tenant.example", body), [], "b@tenant.example"));
  });
  it("collapses the same work order regardless of who forwarded it", () => {
    const body = "Work Order #: 448812\nAddress: 12 Pine Court, Apt 2, Vienna, VA 22180\nDescription: Replace kitchen faucet.";
    expect(contentFingerprint(rec("pm@pm.example", body), [], "pm@pm.example")).toBe(contentFingerprint(rec("office@fictional-decorating.example", "---------- Forwarded message ---------\n" + body), [], "office@fictional-decorating.example"));
  });
  it("treats a changed attachment as different content", () => {
    const r = rec("pm@pm.example", "Work Order #: 448812");
    expect(contentFingerprint(r, ["aaa"])).not.toBe(contentFingerprint(r, ["bbb"]));
  });
});
