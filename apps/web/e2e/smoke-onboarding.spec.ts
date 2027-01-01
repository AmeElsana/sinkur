import { test, expect } from "@playwright/test";
test("@smoke business profile is editable and Needs review lists queued items", async ({ page }) => {
  await page.goto("/settings/business");
  await expect(page.getByRole("heading", { name: "Business profile" })).toBeVisible();
  const name = "Fictional Trades Co " + Date.now();
  await page.getByLabel("Business name").fill(name);
  const plumbing = page.locator("label.profile-chip", { hasText: "Plumbing" });
  if (!(await plumbing.getAttribute("data-checked"))) await plumbing.click();
  await page.getByLabel("Team size").selectOption("2-5");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("status")).toHaveText("Business profile saved.");
  await page.reload();
  await expect(page.getByLabel("Business name")).toHaveValue(name);
  await page.getByRole("link", { name: "Needs review", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Needs review" })).toBeVisible();
  await expect(page.getByRole("link", { name: /^All \(\d+\)$/ })).toBeVisible();
});
