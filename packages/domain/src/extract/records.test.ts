import { describe, expect, it } from "vitest";
import { extractRecord, parseDate, parseMoney } from "./records.js";
import { parseAddress, unitMatch } from "./address.js";

// All names, companies, addresses and numbers below are fictional.
const PM_WO_PDF = `MAPLEWOOD PROPERTY MANAGEMENT
WORK ORDER
Work Order #: 48213
Work Order Date: 03/14/2026
Requested Completion: 03/21/2026
Priority: Normal
Property: Maplewood Commons
Address: 4521 Elmwood Drive, Apt 3B, Annandale, VA 22003
Tenant: Jordan Rivera  Phone: (703) 555-0142
Property Manager: Casey Morgan, Maplewood Property Management
Email: cmorgan@maplewood-pm.example
NTE: $350.00
Description: Kitchen faucet leaking under sink. Replace cartridge or faucet as needed.
Vendor: Fictional Decorating Co.`;

const input = (over: Partial<Parameters<typeof extractRecord>[0]>) => ({
  subject: "", from: { name: "Sender", email: "sender@example.test" }, body: "", sentAt: new Date("2026-03-15T14:00:00Z"), ownDomains: ["fictional-decorating.example"], ...over,
});

describe("parsers", () => {
  it("parses common date formats and rejects impossible dates", () => {
    expect(parseDate("03/14/2026")).toBe("2026-03-14");
    expect(parseDate("3/4/26")).toBe("2026-03-04");
    expect(parseDate("2026-03-14")).toBe("2026-03-14");
    expect(parseDate("March 14, 2026")).toBe("2026-03-14");
    expect(parseDate("Sat, Mar 14 2026")).toBe("2026-03-14");
    expect(parseDate("14 March 2026")).toBe("2026-03-14");
    expect(parseDate("02/30/2026")).toBeNull();
  });
  it("parses money to integer cents", () => {
    expect(parseMoney("$1,234.56")).toBe(123456);
    expect(parseMoney("$350")).toBe(35000);
    expect(parseMoney("349.99")).toBe(34999);
  });
});

describe("address and unit matching", () => {
  it("normalizes suffixes and units so the same apartment matches", () => {
    const a = parseAddress("4521 Elmwood Drive, Apt 3B, Annandale, VA 22003")!;
    const b = parseAddress("4521 ELMWOOD DR Unit 3b Annandale VA 22003")!;
    expect(a).toMatchObject({ line1: "4521 ELMWOOD DR", unit: "3B", city: "ANNANDALE", state: "VA", postal: "22003" });
    expect(a.unitKey).toBe(b.unitKey);
    expect(unitMatch(a, b)).toBe("same");
  });
  it("never merges two apartments in the same building", () => {
    const a = parseAddress("4521 Elmwood Drive, Apt 3B, Annandale, VA 22003")!;
    const c = parseAddress("4521 Elmwood Drive #3C Annandale, VA 22003")!;
    expect(a.buildingKey).toBe(c.buildingKey);
    expect(a.unitKey).not.toBe(c.unitKey);
    expect(unitMatch(a, c)).toBe("different");
  });
  it("leaves building-only addresses uncertain instead of guessing a unit", () => {
    const a = parseAddress("4521 Elmwood Drive, Apt 3B, Annandale, VA 22003")!;
    const building = parseAddress("4521 Elmwood Dr, Annandale, VA 22003")!;
    expect(unitMatch(a, building)).toBe("uncertain");
  });
});

describe("extraction scenarios", () => {
  it("1. property management work order PDF: fields, dates kept apart, NTE is not an amount", () => {
    const r = extractRecord(input({ subject: "Work Order 48213 - Maplewood Commons", from: { name: "Casey Morgan", email: "cmorgan@maplewood-pm.example" }, body: "Please see attached work order.", attachments: [{ name: "WO-48213.pdf", text: PM_WO_PDF }] }));
    expect(r.classification).toBe("business");
    expect(r.kind).toBe("work_order");
    expect(r.workOrderNumber?.value).toBe("48213");
    expect(r.originalWorkOrderDate).toMatchObject({ value: "2026-03-14", confidence: "high" });
    expect(r.requestedCompletionDate?.value).toBe("2026-03-21");
    expect(r.authorizationLimitCents?.value).toBe(35000);
    expect(r.invoiceTotalCents).toBeUndefined();
    expect(r.amountDueCents).toBeUndefined();
    expect(r.paymentAmountCents).toBeUndefined();
    expect(r.property?.value).toMatchObject({ line1: "4521 ELMWOOD DR", unit: "3B", postal: "22003" });
    expect(r.tenant?.value).toMatchObject({ name: "Jordan Rivera", phone: "(703) 555-0142" });
    expect(r.propertyManager?.value.name).toBe("Casey Morgan");
    expect(r.scope?.value).toContain("Kitchen faucet leaking");
    expect(r.statusClaim?.value).toBe("requested");
    expect(r.trades).toContain("plumbing");
  });

  it("2. homeowner request without a work order number", () => {
    const r = extractRecord(input({ subject: "Bathroom ceiling stain", from: { name: "Pat Lee", email: "pat.lee@homemail.example" }, body: "Hi,\n\nWe have a brown stain on the bathroom ceiling under the upstairs shower. Could you come take a look and give us an estimate to repair and repaint? We live at 87 Birch Lane, Fairfax, VA 22030.\n\nWe are available any weekday after 3pm.\n\nThanks,\nPat" }));
    expect(r.kind).toBe("service_request");
    expect(r.workOrderNumber).toBeUndefined();
    expect(r.customer?.value).toMatchObject({ name: "Pat Lee", email: "pat.lee@homemail.example" });
    expect(r.customer?.confidence).toBe("low");
    expect(r.property?.value).toMatchObject({ line1: "87 BIRCH LN", city: "FAIRFAX", postal: "22030" });
    expect(r.schedulingRequest).toBeTruthy();
    expect(r.statusClaim?.value).toBe("requested");
    expect(r.trades).toEqual(expect.arrayContaining(["painting"]));
  });

  it("3. forwarded duplicate work order keeps the number and does not use the forward date as the order date", () => {
    const r = extractRecord(input({ subject: "Fwd: Work Order 48213 - Maplewood Commons", from: { name: "Office", email: "office@fictional-decorating.example" }, sentAt: new Date("2026-04-02T12:00:00Z"), body: "FYI\n\n---------- Forwarded message ---------\nFrom: Casey Morgan <cmorgan@maplewood-pm.example>\nDate: Sat, Mar 14, 2026\nSubject: Work Order 48213\n\nWork Order #: 48213\nAddress: 4521 Elmwood Drive, Apt 3B, Annandale, VA 22003\nDescription: Kitchen faucet leaking." }));
    expect(r.forwarded).toBe(true);
    expect(r.workOrderNumber?.value).toBe("48213");
    expect(r.originalWorkOrderDate).toBeUndefined();
    expect(r.warnings).toContain("Original work order date not found.");
    expect(r.customer).toBeUndefined();
  });

  it("8. emergency is flagged from wording", () => {
    const r = extractRecord(input({ subject: "EMERGENCY - water pouring from ceiling unit 2A", body: "Tenant reports active leak, water pouring through the light fixture at 12 Cedar Court, Unit 2A, Vienna, VA 22180. Please send someone immediately." }));
    expect(r.priority.value).toBe("emergency");
    expect(r.property?.value.unit).toBe("2A");
  });

  it("9. invoice with missing fields warns instead of inventing values", () => {
    const r = extractRecord(input({ subject: "Invoice", body: "Attached is our invoice for the hallway painting.\nThank you for your business." }));
    expect(r.kind).toBe("invoice");
    expect(r.invoiceTotalCents).toBeUndefined();
    expect(r.warnings).toEqual(expect.arrayContaining(["Invoice number not found.", "Invoice amount not found."]));
  });

  it("invoice with an authorization line uses only the invoice total", () => {
    const r = extractRecord(input({ subject: "Invoice INV-1042 for WO 48213", body: "Invoice #: INV-1042\nWork Order #: 48213\nNot to exceed: $350.00\nLabor: $180.00\nMaterials: $95.50\nInvoice Total: $275.50\nAmount Due: $275.50" }));
    expect(r.invoiceNumber?.value).toBe("INV-1042");
    expect(r.invoiceTotalCents?.value).toBe(27550);
    expect(r.amountDueCents?.value).toBe(27550);
    expect(r.authorizationLimitCents?.value).toBe(35000);
  });

  it("an email with only an NTE never produces an invoice amount", () => {
    const r = extractRecord(input({ subject: "Invoice for WO 48213", body: "Please invoice against WO 48213. Approved up to $500.00." }));
    expect(r.invoiceTotalCents).toBeUndefined();
    expect(r.amountDueCents).toBeUndefined();
    expect(r.authorizationLimitCents?.value).toBe(50000);
    expect(r.warnings).toContain("Only an authorization limit was found; it is not an invoice amount.");
  });

  it("requested completion is not completed work; explicit completion is", () => {
    const req = extractRecord(input({ subject: "WO 51001", body: "Work Order #: 51001\nPlease complete by 04/10/2026. Work needs to be completed before the new tenant moves in." }));
    expect(req.statusClaim?.value).toBe("requested");
    expect(req.requestedCompletionDate?.value).toBe("2026-04-10");
    expect(req.originalWorkOrderDate?.value).not.toBe("2026-04-10");
    const done = extractRecord(input({ subject: "RE: WO 51001", body: "The work has been completed. Photos attached." }));
    expect(done.statusClaim?.value).toBe("completed");
  });

  it("ambiguous payment mail never implies payment", () => {
    for (const body of ["Has payment been sent for invoice 1042?", "We will send payment of $275.50 next week.", "Reminder: invoice 1042 for $275.50 is past due.", "Did you receive the payment?", "Payment has not been received yet."]) {
      const r = extractRecord(input({ subject: "Invoice 1042", body }));
      expect(r.paymentAmountCents, body).toBeUndefined();
    }
    const paid = extractRecord(input({ subject: "Remittance", body: "Payment has been sent in the amount of $275.50 for invoice 1042. Check #10422." }));
    expect(paid.paymentAmountCents?.value).toBe(27550);
    expect(paid.paymentReference?.value).toBe("10422");
  });

  it("19. personal and marketing mail are filtered", () => {
    expect(extractRecord(input({ subject: "Dinner Sunday?", body: "Hi honey, family dinner at mom's on Sunday. Love you!" })).classification).toBe("personal");
    expect(extractRecord(input({ subject: "Spring sale", body: "Get 20% off all paint this weekend. Unsubscribe | View in browser" })).classification).toBe("marketing");
  });

  it("two separate jobs at the same property stay distinguishable by work order and unit", () => {
    const a = extractRecord(input({ subject: "WO 60001", body: "Work Order #: 60001\nAddress: 900 Oak Street, Unit 101, Arlington, VA 22201\nDescription: Replace bedroom door." }));
    const b = extractRecord(input({ subject: "WO 60002", body: "Work Order #: 60002\nAddress: 900 Oak St, Unit 102, Arlington, VA 22201\nDescription: Paint living room." }));
    expect(a.workOrderNumber?.value).not.toBe(b.workOrderNumber?.value);
    expect(a.property?.value.buildingKey).toBe(b.property?.value.buildingKey);
    expect(a.property?.value.unitKey).not.toBe(b.property?.value.unitKey);
  });
});

describe("scope fallback", () => {
  it("uses the descriptive paragraph without label lines", () => {
    const r = extractRecord(input({ subject: "WO 123456", body: "Work order: WO-123456\nPlease repair the leaking faucet in unit 3." }));
    expect(r.scope?.value).toBe("Please repair the leaking faucet in unit 3.");
  });
});
