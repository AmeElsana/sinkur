import { test as base, expect } from "@playwright/test";

/** Next dev + MapLibre often never reach `load`; smoke only needs DOM. */
export const test = base.extend({
  page: async ({ page }, use) => {
    const goto = page.goto.bind(page);
    page.goto = (url, options) =>
      goto(url, { waitUntil: "domcontentloaded", ...options });
    await use(page);
  },
});

export { expect };