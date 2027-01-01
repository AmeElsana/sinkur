import { test, expect } from "@playwright/test";
test.use({ trace: "off", video: "off", screenshot: "off" });
test("@smoke digital estimate approval on mobile", async ({ page, browser }) => {
    test.skip(!process.env.DIGITAL_FIXTURE || !process.env.DIGITAL_SESSION, "Disposable local fixture only");
    await page.context().addCookies([{ name: "sinkur_session", value: process.env.DIGITAL_SESSION!, url: process.env.PLAYWRIGHT_BASE_URL! }]);
    await page.goto("/estimates/" + process.env.DIGITAL_FIXTURE);
    await page.getByLabel("Description").fill("Paint kitchen");
    await page.getByLabel("Price (USD)").fill("125");
    for (const label of ["assets", "exclusions", "terms"])
        await page.getByLabel(label, { exact: true }).fill("Sample " + label);
    await page.getByLabel("Deadline").fill("2040-01-01T12:00");
    await page.getByText("Save draft").click();
    await page.getByLabel(/independently verified/).check();
    await page.getByText("Issue saved version 1").click();
    const link = await page.getByLabel(/Copy link/).inputValue();
    const pin = await page.locator("aside strong").last().innerText();
    const phone = await browser.newPage({ viewport: { width: 375, height: 780 }, isMobile: true });
    try {
        await phone.goto(link);
        expect(phone.url()).not.toContain("#");
        await phone.getByLabel("Separate PIN").fill(pin);
        await phone.getByRole("button", { name: "Review" }).click();
        await expect(phone.getByText(/Paint kitchen/)).toBeVisible();
        expect(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        await phone.getByLabel("Your full name").fill("Demo Home");
        await phone.getByLabel(/I approve/).check();
        await phone.getByText("Approve estimate").click();
        await expect(phone.getByRole("status")).toContainText("not yet scheduled");
    }
    finally {
        await phone.close();
    }
});
