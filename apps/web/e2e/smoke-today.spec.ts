import { test, expect } from "./smoke";

test.describe("@smoke Today dashboard", () => {
  test("office home shows schedule, follow-ups, and map", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Today", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: /New call/i })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Schedule" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Customer follow-ups" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Weekly workload" })).toBeVisible();

    const mapRoot = page.locator(".visit-map");
    await expect(mapRoot).toBeVisible();
    await expect
      .poll(
        async () => {
          const loading = await page.getByText("Loading map…").isVisible().catch(() => false);
          const canvas = await page.locator(".maplibregl-canvas").count();
          return !loading && canvas > 0;
        },
        { timeout: 20_000, message: "MapLibre map should finish loading" },
      )
      .toBe(true);
  });
});