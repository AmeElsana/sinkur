import { describe, it, expect } from "vitest";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
const base = process.env.API_URL ?? "http://127.0.0.1:3001";
const tenant = process.env.DEV_TENANT_ID;
const fixtures = process.env.SINKUR_MAIL_FIXTURE_DIR;
const root = `${base}/v1/tenants/${tenant}/mail-accounts`;
const admin = { "content-type": "application/json", "x-clerk-user-id": process.env.DEV_CLERK_USER_ID ?? "user_bootstrap_admin" };
const tech = { ...admin, "x-clerk-user-id": process.env.DEV_TECHNICIAN_CLERK_USER_ID ?? "tech_pilot_1" };
const post = (path: string, body: unknown = {}, headers = admin) => fetch(root + path, { method: "POST", headers, body: JSON.stringify(body) });

describe.runIf(Boolean(tenant && process.env.RUN_INTEGRATION_TESTS && fixtures))("mail accounts API (synthetic mailbox)", () => {
  it("connects, syncs, pauses, resumes and disconnects a mailbox with role checks", async () => {
    const tag = Date.now();
    const address = `inbox-${tag}@fixture-co.test`;
    const dir = join(fixtures!, address);
    await mkdir(dir, { recursive: true });
    const mail = (n: number, hoursAgo: number, subject: string) => writeFile(join(dir, `${n}.eml`), `Message-ID: <api-${tag}-${n}@fixture.test>\r\nDate: ${new Date(Date.now() - hoursAgo * 3600_000).toUTCString()}\r\nFrom: Fictional PM <pm@fixture-pm.test>\r\nTo: ${address}\r\nSubject: ${subject}\r\n\r\nWork order: WO-A${tag}-${n}\r\nPlease repair the leaking faucet in unit 3.\r\n`);
    await mail(1, 5, "Work order request");
    await mail(2, 30, "Work order follow-up");

    expect((await post("/fixture", { address }, tech)).status).toBe(403);
    const created = await post("/fixture", { address });
    expect(created.status).toBe(200);
    const { account } = await created.json();
    expect(account).toMatchObject({ address, provider: "fixture", status: "active" });

    const synced = await (await post(`/${account.id}/sync?wait=1`)).json();
    expect(synced).toMatchObject({ status: "succeeded", added: 2 });
    let list = await (await fetch(root, { headers: admin })).json();
    let row = list.accounts.find((a: { id: string }) => a.id === account.id);
    expect(row).toMatchObject({ messagesSynced: 2, historyCompletedDays: 90, lastError: null });
    expect(row.lastSuccessAt).toBeTruthy();
    expect(JSON.stringify(list)).not.toMatch(/credentialRef|refresh/i);

    await mail(3, 0, "New work order");
    expect(await (await post(`/${account.id}/sync?wait=1`)).json()).toMatchObject({ status: "succeeded", added: 1 });

    expect((await post(`/${account.id}/pause`)).status).toBe(200);
    expect((await post(`/${account.id}/sync?wait=1`)).status).toBe(409);
    expect((await post(`/${account.id}/resume`)).status).toBe(200);
    expect((await fetch(`${root}/${account.id}`, { method: "PATCH", headers: admin, body: JSON.stringify({ historyTargetDays: 45 }) })).status).toBe(400);

    const runs = await (await fetch(`${root}/${account.id}/runs`, { headers: admin })).json();
    expect(runs.runs.length).toBeGreaterThanOrEqual(2);

    expect((await fetch(`${root}/${account.id}`, { method: "DELETE", headers: tech })).status).toBe(403);
    const gone = await (await fetch(`${root}/${account.id}`, { method: "DELETE", headers: admin })).json();
    expect(gone.account.status).toBe("disconnected");
    list = await (await fetch(root, { headers: admin })).json();
    row = list.accounts.find((a: { id: string }) => a.id === account.id);
    expect(row.messagesSynced).toBe(3);
  });

  it("validates IMAP input and reports missing sign-in clients clearly", async () => {
    expect((await post("/imap", { host: "not a host", address: "x@y.test", password: "p" })).status).toBe(400);
    expect((await post("/imap", { host: "imap.example.test", port: 143, address: "x@y.test", password: "p" })).status).toBe(400);
    const list = await (await fetch(root, { headers: admin })).json();
    if (!list.providers.gmail) {
      const r = await post("/oauth/start", { provider: "gmail", redirectUri: "http://127.0.0.1:3000/api/oauth/callback" });
      expect(r.status).toBe(409);
      expect((await r.json()).error).toBe("provider_not_configured");
    }
    expect((await post("/oauth/start", { provider: "yahoo", redirectUri: "http://127.0.0.1:3000/api/oauth/callback" })).status).toBe(400);
  });
});
