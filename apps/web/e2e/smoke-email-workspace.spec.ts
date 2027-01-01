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

test("@smoke a confirmed inbox order opens a job for the reviewed customer", async ({ page }) => {
  const tag = Date.now();
  const ref = "WO-" + tag;
  const name = "Fictional Office " + tag;
  await page.goto("/email-workspace");
  await page.getByLabel("Choose files").setInputFiles({
    name: "request-" + tag + ".txt", mimeType: "text/plain",
    buffer: Buffer.from([
      "Work order: " + ref, "Customer: " + name, "Customer email: office-" + tag + "@example.invalid",
      "Status: In progress", "Description: Repaint the hallway.",
    ].join("\n")),
  });
  await page.getByRole("button", { name: "Import files" }).click();
  const row = page.getByRole("row").filter({ hasText: ref });
  await row.getByRole("button", { name: "Review", exact: true }).click();
  await page.getByRole("button", { name: "Confirm document" }).click();
  await row.getByRole("button", { name: "Create job" }).click();
  const form = page.getByRole("form", { name: "Create job" });
  await expect(form.getByLabel("Customer name")).toHaveValue(name);
  await expect(form.getByLabel("Work order reference")).toHaveValue(ref);
  await expect(form.getByLabel("Service date")).toHaveValue("");
  await expect(form.getByLabel("Status")).toHaveValue("unscheduled");
  await form.getByRole("button", { name: "Create job" }).click();
  await expect(page.getByRole("heading", { name: "Job " + ref })).toBeVisible();
  await expect(page.getByRole("link", { name, exact: true })).toBeVisible();
  await page.goto("/email-workspace");
  await expect(row.getByRole("link", { name: "View job" })).toBeVisible();
});
