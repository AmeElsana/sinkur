import {test,expect} from "./smoke";
test("@smoke publishes historical job and source invoice into native directories",async({page})=>{
 const tag=Date.now(),name="Historic Browser "+tag,ref="WO-"+tag,inv="INV-"+tag,email=`historic-${tag}@example.invalid`;
 await page.goto("/setup?import=clients");
 if(await page.getByRole("button",{name:"Import more email"}).isVisible())await page.getByRole("button",{name:"Import more email"}).click();
 await page.getByLabel("Choose email files").setInputFiles([
  {name:"historic-job-"+tag+".txt",mimeType:"text/plain",buffer:Buffer.from(`Work order: ${ref}\nCustomer: ${name}\nCustomer email: ${email}\nStatus: Completed\nService date: 2025-02-03\nDescription: Repaired unit`)},
  {name:"historic-invoice-"+tag+".txt",mimeType:"text/plain",buffer:Buffer.from(`Invoice: ${inv}\nWork order: ${ref}\nCustomer: ${name}\nCustomer email: ${email}\nInvoice date: 2025-02-04\nInvoice total: USD 200.00\nBalance due: USD 75.00`)}
 ]);
 await page.getByRole("button",{name:"Scan email files"}).click();
 await expect(page.getByRole("heading",{name:"Confirm your client directory."})).toBeVisible();
 await page.getByRole("row").filter({hasText:"historic-job-"+tag+".txt"}).getByRole("checkbox").check();
 await page.getByRole("row").filter({hasText:"historic-invoice-"+tag+".txt"}).getByRole("checkbox").check();
 await page.getByRole("button",{name:"Import 2 selected clients"}).click();
 await expect(page.getByRole("heading",{name:"Import jobs and invoices."})).toBeVisible();
 await page.getByRole("row").filter({hasText:"historic-job-"+tag+".txt"}).getByRole("button",{name:"Review history"}).click();
 await page.getByRole("button",{name:"Publish job"}).click();
 await expect(page.getByRole("link",{name:ref,exact:true})).toBeVisible();
 await page.getByRole("row").filter({hasText:"historic-invoice-"+tag+".txt"}).getByRole("button",{name:"Review history"}).click();
 await page.getByRole("button",{name:"Publish invoice"}).click();
 await expect(page.getByRole("link",{name:inv,exact:true})).toBeVisible();
 await page.getByRole("button",{name:"Finish history review"}).click();
 await page.getByRole("button",{name:"Open Sinkur dashboard"}).click();
 await page.goto("/jobs?status=completed");await expect(page.getByRole("link",{name:ref,exact:true})).toBeVisible();
 await page.goto("/invoices?q="+encodeURIComponent(inv));await page.getByRole("link",{name:inv,exact:true}).click();
 await expect(page.getByText("$75.00",{exact:true})).toBeVisible();
});
