import {describe,it,expect} from "vitest";
const base=process.env.API_URL??"http://127.0.0.1:3001",tenant=process.env.DEV_TENANT_ID;
const root=`${base}/v1/tenants/${tenant}`,route=root+"/profitability";
const headers={"content-type":"application/json","x-clerk-user-id":process.env.DEV_CLERK_USER_ID??"user_bootstrap_admin","x-role":"dispatcher"};
const post=(path:string,body:unknown)=>fetch(path,{method:"POST",headers,body:JSON.stringify(body)});
describe.runIf(Boolean(tenant&&process.env.RUN_INTEGRATION_TESTS))("job profitability",()=>{
 it("links documented receipts once, records labor and reverses corrections; invoice opening settlement is counted once",async()=>{
  const tag=Date.now(),name="Profit "+tag,ref="WO-"+tag;
  const c=await(await post(root+"/customers",{name,email:`profit-${tag}@example.invalid`})).json();
  const files=[
   ["job.txt",`Work order: ${ref}\nCustomer: ${name}\nStatus: Completed\nDescription: Replaced valve`],
   ["invoice.txt",`Invoice: INV-${tag}\nWork order: ${ref}\nInvoice total: USD 250.00\nBalance due: USD 150.00`],
   ["receipt.txt",`Receipt\nWork order: ${ref}\nVendor: Example Materials\nTotal: USD 30.00`]
  ];
  const imported=await post(root+"/email-workspace/import",{files:files.map(([name,text])=>({name,data:Buffer.from(text!).toString("base64")}))});expect(imported.status).toBe(200);
  const docs=(await(await fetch(root+"/email-workspace",{headers})).json()).documents;
  const jd=docs.find((d:any)=>d.orderRef===ref&&d.kind==="work_order"),inv=docs.find((d:any)=>d.invoiceRef==="INV-"+tag),receipt=docs.find((d:any)=>d.orderRef===ref&&d.kind==="receipt");
  const pub=root+"/email-workspace/history/publish";
  const jobRes=await post(pub,{documentId:jd.id,customerId:c.id,kind:"job",reference:ref,eventDate:null,status:"completed",description:"Replaced valve"});expect(jobRes.status).toBe(201);const job=await jobRes.json();
  const invRes=await post(pub,{documentId:inv.id,customerId:c.id,kind:"invoice",reference:"INV-"+tag,eventDate:null,status:"opening",totalCents:25000,balanceDueCents:15000,currency:"USD",orderRef:ref});expect(invRes.status).toBe(201);
  const review=await fetch(root+"/email-workspace/documents/"+receipt.id,{method:"PATCH",headers,body:JSON.stringify({kind:"receipt",orderRef:ref,vendor:"Example Materials",amountCents:3000,currency:"USD",progress:null})});expect(review.status).toBe(200);
  const link=await post(route+"/costs",{jobId:job.id,receiptId:receipt.id});expect(link.status).toBe(201);const cost=await link.json();
  expect((await post(route+"/costs",{jobId:job.id,receiptId:receipt.id})).status).toBe(409);
  const labor=await post(route+"/costs",{jobId:job.id,category:"labor",description:"Two hours",minutes:120,hourlyRateCents:2500});expect(labor.status).toBe(201);
  const report=async()=> (await(await fetch(route,{headers})).json()).jobs.find((j:any)=>j.id===job.id);
  expect(await report()).toMatchObject({billedCents:25000,collectedCents:10000,openingPaidCents:10000,outstandingCents:15000,materialCents:3000,laborCents:5000,totalCostCents:8000,marginCents:17000,complete:false});
  expect((await post(route+"/coverage",{jobId:job.id,materials:true,labor:true,other:true,billing:true,reason:"Reviewed job ledger"})).status).toBe(200);
  expect((await report()).complete).toBe(true);
  const reverse=await fetch(route+"/costs/"+cost.id,{method:"PATCH",headers,body:JSON.stringify({version:cost.version,void:true,reason:"Wrong material receipt"})});expect(reverse.status).toBe(200);
  expect(await report()).toMatchObject({materialCents:0,totalCostCents:5000,marginCents:20000,complete:false});
  expect((await report()).audit.some((a:any)=>a.action==="reversed")).toBe(true);
  expect((await fetch(route,{headers:{...headers,"x-clerk-user-id":"tech_pilot_1"}})).status).toBe(403);
 });
});
