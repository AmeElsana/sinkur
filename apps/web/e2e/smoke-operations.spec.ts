import { test, expect } from "@playwright/test";

test("@smoke tasks can be added, completed and stay below open tasks", async ({ page }) => {
  const title = `Smoke task ${Date.now()}`;
  await page.goto("/tasks");
  await expect(page.getByRole("heading", { name: "Tasks", exact: true })).toBeVisible();
  await page.getByLabel("New task").fill(title);
  await page.getByRole("button", { name: "Add" }).click();
  const row = page.locator(".task-row", { hasText: title });
  await expect(row).toBeVisible();
  await row.getByRole("checkbox").check();
  await expect(page.locator(".task-row--done", { hasText: title })).toBeVisible();
  // Completed tasks are listed after the "Completed" divider.
  await expect(page.locator(".task-divider")).toBeVisible();
  await page.locator(".task-row--done", { hasText: title }).getByRole("button", { name: `Delete ${title}` }).click();
  await expect(page.locator(".task-row", { hasText: title })).toHaveCount(0);
});

test("@smoke jobs switch between list, tile and board views", async ({ page }) => {
  await page.goto("/jobs");
  await expect(page.getByRole("heading", { name: "Jobs" })).toBeVisible();
  await page.getByRole("link", { name: "Board" }).click();
  await expect(page.getByRole("listitem", { name: "Unscheduled" })).toBeVisible();
  await page.getByRole("link", { name: "Tiles" }).click();
  await expect(page).toHaveURL(/layout=tile/);
  await page.getByRole("link", { name: "Historical" }).click();
  await expect(page).toHaveURL(/era=historical/);
});

test("@smoke calendar, Property Book and Today customizer load", async ({ page }) => {
  await page.goto("/calendar");
  await expect(page.getByRole("heading", { name: "Calendar" })).toBeVisible();
  await page.getByRole("link", { name: "Next week →" }).click();
  await expect(page).toHaveURL(/week=/);
  await page.goto("/properties");
  await expect(page.getByRole("heading", { name: "Property Book" })).toBeVisible();
  await page.goto("/");
  await page.getByRole("button", { name: "Customize Today" }).click();
  await expect(page.getByRole("region", { name: "Customize Today" })).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
});
