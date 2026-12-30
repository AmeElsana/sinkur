import {test,expect} from "./smoke";
test("@smoke intelligent dispatch opens the technician and job ranking workflow",async({page})=>{
 await page.goto("/dispatch-assistant");
 await expect(page.getByRole("heading",{name:"Intelligent dispatch"})).toBeVisible();
 await expect(page.getByRole("heading",{name:"1. Technician profiles"})).toBeVisible();
 await expect(page.getByRole("heading",{name:"2. Job requirements"})).toBeVisible();
 await expect(page.getByRole("heading",{name:"3. Rank technicians"})).toBeVisible();
});
