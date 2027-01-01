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
 it("turns a confirmed work order into an open job for a new customer, once",async()=>{
  const ref="WO-"+Date.now()+"J";
  const mail=`From: Dispatch <dispatch@example.invalid>\nSubject: Work order: ${ref}\nDate: Tue, 29 Dec 2026 10:00:00 -0500\nMessage-ID: <${ref}@example.invalid>\n\nWork order: ${ref}\nCustomer: Fictional Client ${ref}\nCustomer email: ${ref.toLowerCase()}@example.invalid\nStatus: In progress\nRepaint the hallway. Synthetic example.`;
  expect((await fetch(route+"/import",{method:"POST",headers,body:JSON.stringify({files:[{name:ref+".eml",data:Buffer.from(mail).toString("base64")}]})})).status).toBe(200);
  const doc=(await (await fetch(route,{headers})).json()).documents.find((d:{orderRef:string})=>d.orderRef===ref);
  expect((await fetch(route+"/documents/"+doc.id,{method:"PATCH",headers,body:JSON.stringify({kind:"work_order",orderRef:ref,vendor:null,amountCents:null,currency:null,progress:"in_progress"})})).status).toBe(200);
  const admin={...headers,"x-role":"admin"};
  const clients=await (await fetch(route+"/clients",{method:"POST",headers:admin,body:JSON.stringify({clients:[{documentId:doc.id,name:"Fictional Client "+ref,email:ref.toLowerCase()+"@example.invalid"}]})})).json();
  expect(clients).toMatchObject({created:1,errors:[]});
  const customerId=clients.customers[0].customerId;
  expect(clients.customers[0].documentId).toBe(doc.id);
  // Asking again links the same customer instead of creating a second one.
  expect((await (await fetch(route+"/clients",{method:"POST",headers:admin,body:JSON.stringify({clients:[{documentId:doc.id,name:"Fictional Client "+ref,email:ref.toLowerCase()+"@example.invalid"}]})})).json()).customers[0].customerId).toBe(customerId);
  const publish=(body:object)=>fetch(route+"/history/publish",{method:"POST",headers:admin,body:JSON.stringify({documentId:doc.id,customerId,kind:"job",reference:ref,eventDate:null,status:"unscheduled",description:"Repaint the hallway.",...body})});
  const made=await publish({});expect(made.status).toBe(201);const job=await made.json();
  const again=await publish({});expect(again.status).toBe(200);expect((await again.json()).id).toBe(job.id);
  expect((await publish({status:"completed"})).status).toBe(409);
  const jobs=await (await fetch(`${base}/v1/tenants/${tenant}/jobs/${job.id}`,{headers:admin})).json();
  expect(JSON.stringify(jobs)).toContain(ref);
  expect(JSON.stringify(jobs)).toContain("unscheduled");
  const listed=(await (await fetch(route,{headers})).json()).documents.find((d:{id:string})=>d.id===doc.id);
  expect(listed.legacyJobId).toBe(job.id);
  expect(listed.customerId).toBe(customerId);
 });
});
