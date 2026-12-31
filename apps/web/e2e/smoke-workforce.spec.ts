import { test, expect } from "@playwright/test";

test("@smoke billing settings, team and agreements pages load", async ({ page }) => {
  await page.goto("/settings/billing");
  await expect(page.getByRole("heading", { name: "Invoices and proposals" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Invoice numbering" })).toContainText("Next number");
  await expect(page.getByRole("region", { name: "Proposal threshold" })).toBeVisible();
  await page.getByRole("button", { name: "New invoice template" }).click();
  await page.getByLabel("Opening note").fill("Smoke preview note");
  await expect(page.getByLabel("Template preview")).toContainText("Smoke preview note");
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.goto("/team");
  await expect(page.getByRole("heading", { name: "Team" })).toBeVisible();
  await page.getByRole("button", { name: "Add employee or subcontractor" }).click();
  await expect(page.getByLabel("Name")).toBeVisible();
  await page.goto("/agreements");
  await expect(page.getByRole("heading", { name: "Recurring agreements" })).toBeVisible();
  await page.getByRole("button", { name: "Preview" }).click();
  await expect(page.getByRole("region", { name: "Create due work" })).toContainText(/due|Nothing is due/);
});
