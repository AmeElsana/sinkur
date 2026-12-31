import { test, expect } from "@playwright/test";

test("@smoke license page shows status and activation without blocking anything", async ({ page }) => {
  await page.goto("/settings/license");
  await expect(page.getByRole("heading", { name: "License" })).toBeVisible();
  await expect(page.getByRole("region", { name: "License status" })).toContainText(/Free trial|Active|Renewal due|Ended|Trial ended/);
  await expect(page.getByRole("region", { name: "Activate" })).toContainText("Installation id");
  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
});
