import {describe,it,expect} from "vitest";
import {randomUUID} from "node:crypto";
const base=process.env.API_URL??"http://127.0.0.1:3001";
const tenant=process.env.DEV_TENANT_ID;
const root=`${base}/v1/tenants/${tenant}`;
const admin={"content-type":"application/json","x-clerk-user-id":process.env.DEV_CLERK_USER_ID??"user_bootstrap_admin"};
const techId=process.env.DEV_TECHNICIAN_CLERK_USER_ID??"tech_pilot_1";
const tech={"content-type":"application/json","x-clerk-user-id":techId};
async function post(path:string,body:unknown,headers:Record<string,string>=admin){return fetch(root+path,{method:"POST",headers:{...headers,"idempotency-key":randomUUID()},body:JSON.stringify(body)});}
describe.runIf(Boolean(tenant&&process.env.RUN_INTEGRATION_TESTS))("field copilot native integration",()=>{
 it("limits access to assignment and makes one approved native invoice draft",async()=>{
  const c=await post("/customers",{name:"Field test "+randomUUID()});expect(c.status).toBe(201);
  const j=await post("/jobs",{customerId:(await c.json()).id,type:"service_call"});expect(j.status).toBe(201);const job=(await j.json()).id;
  const path="/field-copilot/jobs/"+job;
  expect((await fetch(root+path,{headers:tech})).status).toBe(403);
  expect((await post("/jobs/"+job+"/schedule",{technicianClerkUserId:techId,scheduledAt:"2043-04-01T12:00:00Z"})).status).toBe(200);
  const list=await(await fetch(root+"/field-copilot/jobs",{headers:tech})).json();expect(list.items.some((r:{id:string})=>r.id===job)).toBe(true);
  const report={submissionKey:randomUUID(),confirmed:true,notes:"Replaced filter",lines:[{kind:"part",description:"Filter",quantity:2,unitPriceCents:2500}],photos:[{mime:"image/png",data:"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aR8sAAAAASUVORK5CYII=",caption:"Evidence photograph"}]};
  const saved=await post(path+"/reports",report,tech);expect(saved.status).toBe(201);const result=await saved.json();expect(result.preview.totalCents).toBe(5000);
  const again=await post(path+"/reports",report,tech);expect(again.status).toBe(200);expect((await again.json()).id).toBe(result.id);
  const draft=path+"/reports/"+result.id+"/draft-invoice";
  expect((await post(draft,{approved:true},tech)).status).toBe(403);
  expect((await post(draft,{approved:true})).status).toBe(409);
  for(const transition of ["en_route","on_site","complete"])expect((await post("/jobs/"+job+"/transitions",{transition})).status).toBe(200);
  expect((await post(draft,{approved:false})).status).toBe(400);
  const approved=await post(draft,{approved:true});expect(approved.status).toBe(201);const invoice=await approved.json();expect(invoice.status).toBe("draft");
  const retried=await post(draft,{approved:true});expect(retried.status).toBe(200);expect((await retried.json()).id).toBe(invoice.id);
  const actual=await(await fetch(root+"/invoices/"+invoice.id,{headers:admin})).json();expect(actual.status).toBe("draft");
  expect(actual.lines[0].amountCents).toBe(5000);
 });
});
