import { test, expect } from "@playwright/test";

test.use({ trace: "off", video: "off", screenshot: "off" });
test("@smoke issue a visit link, open on mobile and revoke", async ({ page, browser }) => {
  test.skip(process.env.SINKUR_VISIT_PREVIEW !== "1", "Local invitation preview only");
  await page.goto("/calendar");
  const panel = page.locator("details").filter({ hasText: "Visit invitations" });
  await panel.locator("summary").click();
  await panel.getByRole("button", { name: "Create invitation" }).click();
  const field = panel.getByRole("textbox");
  await expect(field).toBeVisible();
  const link = await field.inputValue();
  const mobile = await browser.newPage({ viewport: { width: 375, height: 730 }, hasTouch: true, isMobile: true });
  try {
    await mobile.route("**/visit/resolve", route => route.abort(), { times: 1 });
    await mobile.goto(link);
    await mobile.getByRole("button", { name: "Try again" }).click();
    await expect(mobile.getByRole("heading")).toHaveText("Request a visit");
    await expect(mobile.locator("header")).not.toBeEmpty();
    expect(new URL(mobile.url()).hash).toBe("");
    expect(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await panel.getByRole("button", { name: "Revoke this invitation" }).click();
    await expect(panel.getByRole("status")).toHaveText("Invitation revoked.");
    await mobile.goto("about:blank");
    await mobile.goto(link);
    await expect(mobile.getByRole("heading")).toHaveText("Invitation unavailable");
  } finally {
    await mobile.close();
  }
});
