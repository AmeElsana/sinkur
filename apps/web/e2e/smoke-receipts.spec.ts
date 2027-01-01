import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";

test("@smoke review a statement credit and confirm a cash-free ACH allocation",async({page,request})=>{
  const ref="DEP-"+randomUUID().slice(0,8);
  const base=(process.env.API_URL??"http://127.0.0.1:3001")+"/v1/tenants/"+process.env.DEV_TENANT_ID;
  const post=async(path:string,data:object)=>{
    const res=await request.post(base+path,{data,headers:{"idempotency-key":randomUUID(),
      "x-clerk-user-id":process.env.DEV_CLERK_USER_ID??"user_bootstrap_admin"}});
    expect(res.ok(),await res.text()).toBeTruthy();
    return res.json();
  };
  const customer=await post("/customers",{name:ref});
  const job=await post("/jobs",{customerId:customer.id,type:"service_call"});
  await post("/jobs/"+job.id+"/schedule",{technicianClerkUserId:"test-"+ref});
  for(const transition of ["en_route","on_site","complete"])await post("/jobs/"+job.id+"/transitions",{transition});
  const invoice=await post("/invoices/draft",{jobId:job.id,lines:[{description:"Paint",amountCents:12500}]});
  await post("/invoices/"+invoice.id+"/issue",{});
  await page.goto("/invoices");
  await page.getByRole("link",{name:"Payments & reconciliation"}).click();
  await page.getByLabel("Account alias").fill("Test bank");
  await page.getByLabel("Posted USD transactions").setInputFiles({
    name:"statement.csv",mimeType:"text/csv",
    buffer:Buffer.from(`Date,Amount,Reference,Description\n2025-01-01,125,${ref},Demo credit`)
  });
  await page.getByText("Import statement").click();
  await page.getByText("Review "+ref).click();
  await page.getByLabel("Payer",{exact:true}).fill("Demo");
  await page.getByLabel("Find open invoices").fill(ref);
  await page.getByText("Use balance",{exact:true}).click();
  await expect(page.getByText("Post receipt",{exact:true})).toBeDisabled();
  await page.getByLabel(/I verified the cash/).check();
  await page.getByText("Post receipt",{exact:true}).click();
  await expect(page.locator("summary").filter({hasText:ref})).toContainText("posted");
});
