import {test,expect} from "./smoke";
test("@smoke shows technician and office field copilot workspace",async({page})=>{
 await page.goto("/field-copilot");
 await expect(page.getByRole("heading",{name:"Field copilot"})).toBeVisible();
 await expect(page.getByLabel("Workspace")).toBeVisible();
 await page.getByLabel("Workspace").selectOption("office");
 await expect(page.getByLabel("Job",{exact:true})).toBeVisible();
});

test("@smoke confirms technician report and office approves native invoice draft",async({page,request})=>{
 const tenant=process.env.DEV_TENANT_ID;
 test.skip(!tenant||!process.env.API_URL,"Requires explicit local API and tenant");
 const root=`${process.env.API_URL}/v1/tenants/${tenant}`,headers={"x-clerk-user-id":process.env.DEV_CLERK_USER_ID??"user_bootstrap_admin","content-type":"application/json"};
 const post=async(path:string,data:unknown)=>request.post(root+path,{headers:{...headers,"idempotency-key":crypto.randomUUID()},data});
 const client=await post("/customers",{name:"Field browser "+Date.now()});expect(client.status()).toBe(201);
 const j=await post("/jobs",{customerId:(await client.json()).id,type:"service_call"});expect(j.status()).toBe(201);const job=(await j.json()).id;
 expect((await post("/jobs/"+job+"/schedule",{technicianClerkUserId:process.env.DEV_TECHNICIAN_CLERK_USER_ID??"tech_pilot_1"})).status()).toBe(200);
 await page.goto("/field-copilot");await page.getByLabel("Job",{exact:true}).selectOption(job);
 await page.getByLabel("Work performed, findings and next steps").fill("Installed filter.\nPart: filter | 2 | 25.00");
 await page.getByRole("button",{name:"Extract explicit lines from notes"}).click();
 await expect(page.getByText("Preview total: $50.00")).toBeVisible();
 await page.getByLabel("I reviewed and confirm the factual notes, photos, quantities and proposed prices.").check();
 await page.getByRole("button",{name:"Confirm service report"}).click();
 await expect(page.getByRole("status")).toContainText("Service report confirmed");
 for(const transition of ["en_route","on_site","complete"])expect((await post("/jobs/"+job+"/transitions",{transition})).status()).toBe(200);
 await page.getByLabel("Workspace").selectOption("office");await page.getByLabel("Job",{exact:true}).selectOption(job);
 await page.getByLabel("I approve these exact billable lines for a native invoice draft.").check();
 await page.getByRole("button",{name:"Create invoice draft"}).click();
 await expect(page.getByRole("link",{name:"Open native invoice"})).toBeVisible();
});
