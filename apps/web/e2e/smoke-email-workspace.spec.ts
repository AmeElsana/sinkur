import { test,expect } from "./smoke";
test("@smoke imports and confirms work order, receipt, and project progress",async({page})=>{
 const ref="WO-"+Date.now();
 await page.goto("/email-workspace");
 await expect(page.getByRole("heading",{name:"Project inbox"})).toBeVisible();
 await page.getByLabel("Choose files").setInputFiles([
  {name:"work-order.txt",mimeType:"text/plain",buffer:Buffer.from(`Work order: ${ref}\nStatus: In progress\nVendor: Sample Co`)},
  {name:"receipt.txt",mimeType:"text/plain",buffer:Buffer.from(`Receipt\nWork order: ${ref}\nVendor: Supplier\nTotal: USD 123.45`)}
 ]);
 await page.getByRole("button",{name:"Import files"}).click();
 await expect(page.getByText("Imported 2", {exact:false})).toBeVisible();
 const order=page.getByRole("row").filter({hasText:ref}).filter({hasText:"work-order.txt"});
 await order.getByRole("button",{name:"Review"}).click();
 await page.getByRole("button",{name:"Confirm document"}).click();
 await expect(page.getByRole("row").filter({hasText:ref}).filter({hasText:"in progress"}).first()).toBeVisible();
 const receipt=page.getByRole("row").filter({hasText:ref}).filter({hasText:"receipt.txt"});
 await receipt.getByRole("button",{name:"Review"}).click();
 await page.getByRole("button",{name:"Confirm document"}).click();
 await expect(page.getByRole("row").filter({hasText:ref}).filter({hasText:"USD 123.45"}).first()).toBeVisible();
});
