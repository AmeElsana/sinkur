import {test,expect} from "./smoke";
test("@smoke revenue recovery shows verified balances and review queues",async({page})=>{
 await page.goto("/revenue-recovery");
 await expect(page.getByRole("heading",{name:"Revenue recovery"})).toBeVisible();
 await expect(page.getByRole("heading",{name:"Verified outstanding balances"})).toBeVisible();
 await expect(page.getByRole("heading",{name:/Potential billing gaps from company email/})).toBeVisible();
 await expect(page.getByRole("heading",{name:/Completed work to review/})).toBeVisible();
 await expect(page.getByRole("heading",{name:/Estimate follow-up/})).toBeVisible();
});
