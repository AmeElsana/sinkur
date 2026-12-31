import { test, expect } from "@playwright/test";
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
