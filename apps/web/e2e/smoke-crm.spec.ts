import { test, expect } from "./smoke";

test.describe("@smoke CRM directories", () => {
  test("customers list", async ({ page }) => {
    await page.goto("/customers");
    await expect(page.getByRole("heading", { name: "Customers" })).toBeVisible();
    await expect(page.locator("table.data-table")).toBeVisible();
  });

  test("invoices list", async ({ page }) => {
    await page.goto("/invoices");
    await expect(page.getByRole("heading", { name: "Invoices" })).toBeVisible();
    await expect(page.getByRole("link", { name: "All", exact: true })).toBeVisible();
    await expect(page.locator("table.data-table")).toBeVisible();
  });

  test("open first customer when present", async ({ page }) => {
    await page.goto("/customers");
    const firstLink = page.locator("table.data-table tbody a").first();
    const count = await firstLink.count();
    test.skip(count === 0, "No customers in pilot tenant");
    await firstLink.click();
    await expect(page.getByText("Edit customer", { exact: false })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Timeline" })).toBeVisible();
  });
});