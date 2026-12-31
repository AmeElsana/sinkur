import { describe, it, expect } from "vitest";
const base = process.env.API_URL ?? "http://127.0.0.1:3001";
const tenant = process.env.DEV_TENANT_ID;
const headers = { "content-type": "application/json", "x-clerk-user-id": process.env.DEV_CLERK_USER_ID ?? "user_bootstrap_admin" };
const tech = { ...headers, "x-clerk-user-id": process.env.DEV_TECHNICIAN_CLERK_USER_ID ?? "tech_pilot_1" };
describe.runIf(Boolean(tenant && process.env.RUN_INTEGRATION_TESTS))("business profile and review queue", () => {
  it("saves and edits a multi-trade profile; technicians cannot change it", async () => {
    const route = `${base}/v1/tenants/${tenant}/profile`;
    const body = { businessName: "Fictional Property Services", trades: ["property_maintenance", "plumbing", "painting"], teamSize: "6-15", serviceArea: "Test County" };
    const put = await fetch(route, { method: "PUT", headers, body: JSON.stringify(body) });
    expect(put.status).toBe(200);
    const got = await (await fetch(route, { headers })).json();
    expect(got.profile).toMatchObject({ businessName: body.businessName, trades: body.trades, teamSize: "6-15", emailSetup: "later" });
    expect(got.catalog.trades.length).toBeGreaterThan(10);
    const edit = await fetch(route, { method: "PUT", headers, body: JSON.stringify({ ...body, trades: ["hvac"] }) });
    expect((await edit.json()).profile.trades).toEqual(["hvac"]);
    expect((await fetch(route, { method: "PUT", headers: tech, body: JSON.stringify(body) })).status).toBe(403);
    expect((await fetch(route, { method: "PUT", headers, body: JSON.stringify({ ...body, trades: [] }) })).status).toBe(400);
  });
  it("lists unreviewed imports in the review queue with an urgent emergency", async () => {
    const ref = "WO-R" + Date.now();
    const file = { name: "emergency.txt", data: Buffer.from(`Work order: ${ref}\nEmergency: active leak in unit 2\nStatus: new`).toString("base64") };
    expect((await fetch(`${base}/v1/tenants/${tenant}/email-workspace/import`, { method: "POST", headers, body: JSON.stringify({ files: [file] }) })).status).toBe(200);
    const queue = await (await fetch(`${base}/v1/tenants/${tenant}/review`, { headers })).json();
    const item = queue.items.find((i: { title: string }) => i.title === ref);
    expect(item).toMatchObject({ priority: "urgent", source: "document" });
    const summary = await (await fetch(`${base}/v1/tenants/${tenant}/review/summary`, { headers })).json();
    expect(summary.count).toBeGreaterThanOrEqual(1);
    expect(summary.urgent).toBeGreaterThanOrEqual(1);
    expect((await fetch(`${base}/v1/tenants/${tenant}/review`, { headers: tech })).status).toBe(403);
  });
});
