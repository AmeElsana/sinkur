import { describe,it,expect } from "vitest";
const base=process.env.API_URL??"http://127.0.0.1:3001";
const tenant=process.env.DEV_TENANT_ID;
const route=`${base}/v1/tenants/${tenant}/email-workspace`;
const headers={"content-type":"application/json","x-clerk-user-id":process.env.DEV_CLERK_USER_ID??"user_bootstrap_admin","x-role":"dispatcher"};
describe.runIf(Boolean(tenant&&process.env.RUN_INTEGRATION_TESTS))("email workspace",()=>{
 it("imports, deduplicates, reviews and retrieves a receipt; technicians cannot read it",async()=>{
  const ref="WO-"+Date.now(), file={name:"receipt.txt",data:Buffer.from(`Receipt\nWork order: ${ref}\nVendor: Supplier\nTotal: USD 15.20`).toString("base64")};
  const send=()=>fetch(route+"/import",{method:"POST",headers,body:JSON.stringify({files:[file]})});
  const a=await send();expect(a.status).toBe(200);expect(await a.json()).toMatchObject({added:1,duplicates:0});
  expect(await (await send()).json()).toMatchObject({added:0,duplicates:1});
  let list=await (await fetch(route,{headers})).json();const doc=list.documents.find((d:{orderRef:string})=>d.orderRef===ref);expect(doc.amountCents).toBe(1520);expect(doc.reviewedAt).toBeNull();
  const update=await fetch(route+"/documents/"+doc.id,{method:"PATCH",headers,body:JSON.stringify({kind:"receipt",orderRef:ref,vendor:"Supplier",amountCents:1520,currency:"USD",progress:null})});
  expect(update.status).toBe(200);expect((await update.json()).reviewedAt).toBeTruthy();
  list=await (await fetch(route,{headers})).json();expect(list.documents.find((d:{id:string})=>d.id===doc.id).reviewedAt).toBeTruthy();
  const tech=await fetch(route,{headers:{...headers,"x-clerk-user-id":process.env.DEV_TECHNICIAN_CLERK_USER_ID??"tech_pilot_1","x-role":"technician"}});expect(tech.status).toBe(403);
  const other=await fetch(route.replace(String(tenant),"00000000-0000-0000-0000-000000000001"),{headers});expect(other.status).toBe(403);
 });
});
