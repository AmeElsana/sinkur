import {test,expect} from "./smoke";
test("@smoke setup wizard imports reviewed client and opens existing dashboard",async({page})=>{
 const unique=Date.now(),name="Wizard Client "+unique,email=`wizard-${unique}@example.invalid`;
 await page.goto("/setup?import=clients");
 // Existing imports may cause the wizard to start at review.
 if(await page.getByRole("button",{name:"Import more email"}).isVisible())await page.getByRole("button",{name:"Import more email"}).click();
 await expect(page.getByRole("heading",{name:"Bring your clients with you."})).toBeVisible();
 await page.getByLabel("Choose email files").setInputFiles({name:"wizard-work-order.txt",mimeType:"text/plain",buffer:Buffer.from(`Work order: WO-${unique}\nCustomer: ${name}\nCustomer email: ${email}\nStatus: In progress`)});
 await page.getByRole("button",{name:"Scan email files"}).click();
 await expect(page.getByRole("heading",{name:"Confirm your client directory."})).toBeVisible();
 await page.getByRole("checkbox",{name:"Select "+name}).check();
 await page.getByRole("button",{name:"Import 1 selected client"}).click();
 await expect(page.getByRole("heading",{name:"Import jobs and invoices."})).toBeVisible();
 await page.getByRole("button",{name:"Finish history review"}).click();
 await expect(page.getByRole("heading",{name:"You're ready to work."})).toBeVisible();
 await page.getByRole("button",{name:"Open Sinkur dashboard"}).click();
 await expect(page.getByRole("link",{name:"Today",exact:true})).toBeVisible();
 await page.goto("/customers?q="+encodeURIComponent(name));
 await expect(page.getByText(name,{exact:true})).toBeVisible();
});
