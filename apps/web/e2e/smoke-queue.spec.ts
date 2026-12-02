import { test, expect } from "./smoke";

test.describe("@smoke Dispatch queue", () => {
  test("queue page loads intake forms and job table", async ({ page }) => {
    await page.goto("/queue");
    await expect(page.getByRole("heading", { name: /Dispatch queue/i })).toBeVisible();
    await expect(page.getByText("Thin estimate", { exact: false })).toBeVisible();
    await expect(page.locator("table.data-table")).toBeVisible();
  });
});