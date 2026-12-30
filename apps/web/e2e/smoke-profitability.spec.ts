import {test,expect} from "./smoke";
test("@smoke shows profitability and reconciliation controls for an existing job",async({page})=>{
 await page.goto("/profitability");
 await expect(page.getByRole("heading",{name:"Job profitability"})).toBeVisible();
 const review=page.getByRole("button",{name:"Review costs"}).first();
 if(await review.isVisible()){
  await review.click();
  await expect(page.getByRole("heading",{name:"Record documented cost"})).toBeVisible();
  await expect(page.getByRole("heading",{name:"Reconcile completeness"})).toBeVisible();
 }
});
