import { test, expect } from "@playwright/test";

test("@smoke security, backups and users pages load", async ({ page }) => {
  await page.goto("/settings/security");
  await expect(page.getByRole("heading", { name: "Security and backups" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Network access" })).toContainText("off by default");
  await expect(page.getByRole("button", { name: "Back up now" })).toBeVisible();
  await expect(page.getByText(/Restoring here keeps current accounts/)).toBeVisible();
  if (process.env.SINKUR_SUPPORT_EMAIL) {
    await expect(page.getByRole("link", {name:"Contact support"})).toHaveAttribute("href", "mailto:"+process.env.SINKUR_SUPPORT_EMAIL);
  }
  await page.goto("/settings/users");
  await expect(page.getByRole("heading", { name: "Users and roles" })).toBeVisible();
});
