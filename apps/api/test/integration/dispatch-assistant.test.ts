import {describe,it,expect} from "vitest";
import {randomUUID} from "node:crypto";
const base=process.env.API_URL??"http://127.0.0.1:3001",tenant=process.env.DEV_TENANT_ID;
const root=`${base}/v1/tenants/${tenant}`,prefix=root+"/dispatch-assistant";
const headers={"content-type":"application/json","x-clerk-user-id":process.env.DEV_CLERK_USER_ID??"user_bootstrap_admin"};
const send=(url:string,body:unknown)=>fetch(url,{method:"POST",headers:{...headers,"idempotency-key":randomUUID()},body:JSON.stringify(body)});
describe.runIf(Boolean(tenant&&process.env.RUN_INTEGRATION_TESTS))("dispatch assistant",()=>{
 it("ranks only actual tenant technicians, requires confirmation and prevents known overlap",async()=>{
  const available=await fetch(prefix,{headers});expect(available.status).toBe(200);
  const dataset=await available.json();const tech=dataset.technicians[0];expect(tech).toBeTruthy();
  const denied=await fetch(prefix,{headers:{...headers,"x-clerk-user-id":tech}});expect(denied.status).toBe(403);
  const bad=await send(prefix+"/profile",{technicianClerkUserId:"invented-tech",displayName:"False",skills:[],serviceCities:[],servicePostals:[],dispatchable:true});expect(bad.status).toBe(404);
  const profile=await send(prefix+"/profile",{technicianClerkUserId:tech,displayName:"Dispatch test technician",skills:["HVAC"],serviceCities:["Fairfax"],servicePostals:["22030"],dispatchable:true});expect(profile.status).toBe(200);
  const customer=await (await send(root+"/customers",{name:"Dispatch synthetic customer",property:{line1:"123 Test St",city:"Fairfax",state:"VA",postal:"22030"}})).json();
  const job1=await (await send(root+"/jobs",{customerId:customer.id,propertyId:customer.defaultPropertyId,type:"service_call"})).json();
  const job2=await (await send(root+"/jobs",{customerId:customer.id,propertyId:customer.defaultPropertyId,type:"service_call"})).json();
  for(const job of [job1,job2])expect((await send(prefix+"/requirements",{jobId:job.id,requiredSkills:["HVAC"],urgency:"urgent",durationMinutes:60})).status).toBe(200);
  // Random far-future day so repeated runs against the same database do not overlap earlier bookings.
  const scheduledAt=new Date(Date.now()+86400_000*(1000+Math.floor(Math.random()*20000))).toISOString();
  const request={jobId:job1.id,scheduledAt,technicianClerkUserId:tech};
  const rankings=await (await send(prefix+"/recommend",request)).json();
  expect(rankings.ranked.find((x:any)=>x.technicianClerkUserId===tech).eligible).toBe(true);
  expect((await send(prefix+"/confirm",request)).status).toBe(400);
  expect((await send(prefix+"/confirm",{...request,confirmed:true,acknowledgedUnknown:true})).status).toBe(200);
  expect((await (await fetch(root+"/jobs/"+job1.id,{headers})).json()).status).toBe("scheduled");
  const overlap=await (await send(prefix+"/recommend",{jobId:job2.id,scheduledAt})).json();
  expect(overlap.ranked.find((x:any)=>x.technicianClerkUserId===tech)).toMatchObject({eligible:false,conflicts:1});
  expect((await send(prefix+"/confirm",{jobId:job2.id,scheduledAt,technicianClerkUserId:tech,confirmed:true,acknowledgedUnknown:true})).status).toBe(409);
 });
});
