import { test, expect } from "@playwright/test";
test("@smoke email accounts page offers read-only connections and reports sync state", async ({ page }) => {
  await page.goto("/settings/email");
  await expect(page.getByRole("heading", { name: "Email accounts" })).toBeVisible();
  await expect(page.getByText("It never sends, deletes or changes mail.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Connect Gmail" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Connect Outlook" })).toBeVisible();
  await page.getByRole("button", { name: "Other email (IMAP)" }).click();
  await expect(page.getByLabel("App password")).toHaveAttribute("type", "password");
  await page.goto("/");
  await expect(page.locator(".mail-sync-line")).toBeVisible();
});
