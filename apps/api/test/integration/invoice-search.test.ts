import { describe, it, expect } from "vitest";
const base = process.env.API_URL ?? "http://127.0.0.1:3001";
const tenant = process.env.DEV_TENANT_ID;
const headers = { "x-clerk-user-id": process.env.DEV_CLERK_USER_ID ?? "user_bootstrap_admin" };
describe.runIf(Boolean(tenant && process.env.RUN_INTEGRATION_TESTS))("invoice reference search", () => {
  it("finds historical invoices by reference and treats wildcards literally", async () => {
    const route = `${base}/v1/tenants/${tenant}/invoices`;
    const all = await (await fetch(route + "?limit=100", { headers })).json();
    const withRef = all.items.find((i: { legacyInvoiceRef?: string | null }) => i.legacyInvoiceRef);
    if (withRef) {
      const found = await (await fetch(route + "?q=" + encodeURIComponent(withRef.legacyInvoiceRef.toLowerCase()), { headers })).json();
      expect(found.items.map((i: { id: string }) => i.id)).toContain(withRef.id);
    }
    const wildcard = await fetch(route + "?q=%25", { headers });
    expect(wildcard.status).toBe(200);
    expect((await wildcard.json()).items).toEqual([]);
    expect((await fetch(route + "?q=" + "x".repeat(81), { headers })).status).toBe(400);
  });
});
