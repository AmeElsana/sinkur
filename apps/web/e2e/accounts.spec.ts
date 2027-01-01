import { test, expect } from "@playwright/test";

// Runs against a web server started with SINKUR_AUTH_MODE=local and a business that has no accounts yet:
//   ACCOUNTS_BASE_URL=http://127.0.0.1:3100 npx playwright test e2e/accounts.spec.ts
const base = process.env.ACCOUNTS_BASE_URL;
test.skip(!base, "needs a web server in local-accounts mode (ACCOUNTS_BASE_URL)");

test("first owner, sign-in, roles, forced password change and sign-out", async ({ page, browser }) => {
  await page.goto(`${base}/jobs`);
  await expect(page).toHaveURL(/\/login\?next=%2Fjobs/);
  expect(new URL(page.url()).origin).toBe(new URL(base!).origin);
  await expect(page.getByRole("heading", { name: "Create the owner account" })).toBeVisible();
  await page.getByLabel("Your name").fill("Fictional Owner");
  await page.getByLabel("Email").fill("owner@fictional.example");
  await page.getByLabel("Password", { exact: true }).fill("fictional-owner-pass-1");
  await page.getByLabel("Confirm password").fill("fictional-owner-pass-1");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/jobs$/);
  await expect(page.locator(".sidebar-account")).toContainText("Fictional Owner");

  await page.goto(`${base}/settings/users`);
  await page.getByRole("button", { name: "Add user" }).click();
  await page.getByLabel("Name").fill("Fictional Tech");
  await page.getByLabel("Email").fill("tech@fictional.example");
  await page.getByLabel("Role").selectOption("technician");
  await page.getByLabel("Temporary password").fill("temporary-pass-1");
  await page.getByRole("button", { name: "Add user" }).click();
  await expect(page.getByRole("status")).toContainText("User added");
  await expect(page.locator(".data-table")).toContainText("Fictional Tech");

  // The technician signs in in a separate browser, must replace the temporary password, and sees field views only.
  const tech = await (await browser.newContext()).newPage();
  await tech.goto(`${base}/login`);
  await tech.getByLabel("Email").fill("tech@fictional.example");
  await tech.getByLabel("Password").fill("temporary-pass-1");
  await tech.getByRole("button", { name: "Sign in" }).click();
  await expect(tech).toHaveURL(/\/account\?first=1/);
  await tech.getByLabel("Temporary password").fill("temporary-pass-1");
  await tech.getByLabel("New password (at least 10 characters)").fill("tech-own-pass-22");
  await tech.getByLabel("Confirm new password").fill("tech-own-pass-22");
  await tech.getByRole("button", { name: "Change password" }).click();
  await expect(tech.getByRole("navigation", { name: "Main" })).toContainText("My jobs");
  await expect(tech.getByRole("navigation", { name: "Main" })).not.toContainText("Invoices");
  await tech.goto(`${base}/settings/users`);
  await expect(tech.getByText("You do not have access to user management")).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto(`${base}/invoices`);
  await expect(page).toHaveURL(/\/login/);
});
