import { test, expect } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
test("@smoke a record from email opens with evidence, corrections and decisions", async ({ page }) => {
  await page.goto("/review");
  await expect(page.getByRole("heading", { name: "Needs review" })).toBeVisible();
  const fromEmail = page.locator(".review-item", { hasText: "From email" }).first();
  test.skip((await fromEmail.count()) === 0, "No extracted records in this database yet (run the integration suite first).");
  await fromEmail.getByRole("link", { name: "Review" }).click();
  await expect(page.getByRole("heading", { name: "What Sinkur found" })).toBeVisible();
  await expect(page.getByText("Authorization limit (NTE), not an amount owed")).toBeVisible();
  await expect(page.getByRole("button", { name: "Accept" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Source email" })).toBeVisible();
});

test("@smoke splitting a work order keeps each unit on its own job", async ({ page, request }) => {
  const fixtures = process.env.SINKUR_MAIL_FIXTURE_DIR;
  const tenant = process.env.DEV_TENANT_ID;
  test.skip(!fixtures || !tenant || process.env.SINKUR_ENABLE_FIXTURE_MAIL !== "1", "Requires a synthetic mailbox.");
  const tag = Date.now().toString();
  const inbox = "split-" + tag + "@fictional.example";
  const ref = "6" + tag.slice(-7);
  const dir = join(fixtures!, inbox);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "order.eml"), [
    "Message-ID: <split-" + tag + "@fictional.example>",
    "Date: " + new Date(Date.now() - 60000).toUTCString(),
    "From: Casey Morgan <casey" + tag + "@fictional-pm.example>",
    "To: " + inbox, "Subject: Work Order " + ref, "",
    "Work Order #: " + ref,
    "Address: 4200 Maple Street, Apt 101, Annandale, VA 22003",
    "Property Manager: Casey Morgan",
    "Email: casey" + tag + "@fictional-pm.example",
    "Description: Repair leaking faucet.",
  ].join("\r\n"));

  const api = (process.env.API_URL ?? "http://127.0.0.1:3001") + "/v1/tenants/" + tenant;
  const headers = { "x-clerk-user-id": process.env.DEV_CLERK_USER_ID ?? "user_bootstrap_admin" };
  const created = await request.post(api + "/mail-accounts/fixture", { headers, data: { address: inbox } });
  expect(created.ok()).toBeTruthy();
  const { account } = await created.json();
  const sync = await request.post(api + "/mail-accounts/" + account.id + "/sync?wait=1", { headers, data: {} });
  expect(await sync.json()).toMatchObject({ status: "succeeded" });
  const list = await request.get(api + "/records?status=pending_review&limit=500", { headers });
  const original = (await list.json()).records.find((r: { workOrderNumber: string }) => r.workOrderNumber === ref);
  expect(original).toBeTruthy();

  await page.goto("/review/" + original.id);
  await page.getByLabel("Unit for split record").fill("102");
  const split = page.waitForResponse("**/api/records/" + original.id + "/split");
  await page.getByRole("button", { name: "Split for another unit" }).click();
  const { record } = await (await split).json();
  await expect(page.getByText(/second record was created for unit 102/)).toBeVisible();

  async function accept(id: string) {
    const response = page.waitForResponse("**/api/records/" + id + "/accept");
    await page.getByRole("button", { name: "Accept", exact: true }).click();
    const accepted = await response;
    expect(accepted.status(), await accepted.text()).toBe(200);
    const result = await accepted.json();
    expect(result.jobId).toBeTruthy();
    await expect(page).toHaveURL(new RegExp("/jobs/" + result.jobId + "$"));
    return result;
  }
  const first = await accept(original.id);
  await page.goto("/review/" + record.id);
  await expect(page.getByLabel(/^Unit Edited/)).toHaveValue("102");
  const second = await accept(record.id);
  expect(second.customerId).toBe(first.customerId);
  expect(second.propertyId).not.toBe(first.propertyId);
  expect(second.jobId).not.toBe(first.jobId);
});
