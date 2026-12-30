import {describe,it,expect} from "vitest";
const base=process.env.API_URL??"http://127.0.0.1:3001",tenant=process.env.DEV_TENANT_ID,root=base+"/v1/tenants/"+tenant;
const headers={"content-type":"application/json","x-clerk-user-id":"user_bootstrap_admin","x-role":"admin"};
const post=(path:string,body:unknown,method="POST")=>fetch(root+path,{method,headers:{...headers,"idempotency-key":crypto.randomUUID()},body:JSON.stringify(body)});
describe.runIf(Boolean(tenant&&process.env.RUN_INTEGRATION_TESTS))("revenue recovery entry point",()=>{
 it("flags historical unbilled work without claiming money; calculates opening balance and reviewed dates",async()=>{
  const t=Date.now(),name="Recovery "+t;
  const c=await(await post("/customers",{name,email:"recovery-"+t+"@example.invalid"})).json();
  const texts=[["work-order.txt","Work order: WO-"+t+"\nCustomer: "+name+"\nStatus: Completed\nService date: 2025-02-03\nDescription: Installed valve"],["invoice.txt","Invoice: INV-"+t+"\nCustomer: "+name+"\nInvoice date: 2025-02-04\nGrand total: USD 250.00\nAmount paid: USD 100.00\nBalance due: USD 150.00"]];
  expect((await post("/email-workspace/import",{files:texts.map(([name,text])=>({name,data:Buffer.from(text!).toString("base64")}))})).status).toBe(200);
  const docs=(await(await fetch(root+"/email-workspace",{headers})).json()).documents;
  const jdoc=docs.find((d:any)=>d.orderRef==="WO-"+t),idoc=docs.find((d:any)=>d.invoiceRef==="INV-"+t);
  const jr=await post("/email-workspace/history/publish",{documentId:jdoc.id,customerId:c.id,kind:"job",reference:"WO-"+t,eventDate:"2025-02-03",status:"completed",description:"Installed valve"});expect(jr.status).toBe(201);const job=await jr.json();
  const ir=await post("/email-workspace/history/publish",{documentId:idoc.id,customerId:c.id,kind:"invoice",reference:"INV-"+t,eventDate:"2025-02-04",status:"opening",totalCents:25000,balanceDueCents:15000,currency:"USD",orderRef:null});expect(ir.status).toBe(201);const invoice=await ir.json();
  const recovery=()=>fetch(root+"/revenue-recovery",{headers}).then(r=>r.json()); let d=await recovery();
  expect(d.unbilledJobs.find((x:any)=>x.id===job.id)).toMatchObject({legacyHistorical:true,amountCents:null});
  expect(d.outstandingInvoices.find((x:any)=>x.id===invoice.id)).toMatchObject({balanceCents:15000,state:"due_date_unknown"});
  expect((await post("/revenue-recovery/invoices/"+invoice.id+"/due-date",{dueDate:"2025-02-30"},"PATCH")).status).toBe(400);
  expect((await post("/revenue-recovery/invoices/"+invoice.id+"/due-date",{dueDate:"2025-03-04"},"PATCH")).status).toBe(200);
  d=await recovery();expect(d.outstandingInvoices.find((x:any)=>x.id===invoice.id)).toMatchObject({balanceCents:15000,state:"overdue",dueDate:"2025-03-04"});
  const sent=await(await post("/estimates",{customerId:c.id,totalCents:10000})).json();
  expect((await post("/estimates/"+sent.estimateId+"/send",{})).status).toBe(200);
  const estimate=await(await fetch(root+"/estimates/"+sent.estimateId,{headers})).json();expect(estimate.sentAt).toBeTruthy();
  expect((await post("/revenue-recovery/estimates/"+sent.estimateId+"/follow-up",{followedUp:false})).status).toBe(400);
  expect((await post("/revenue-recovery/estimates/"+sent.estimateId+"/follow-up",{followedUp:true})).status).toBe(200);
  const deny=await fetch(root+"/revenue-recovery",{headers:{...headers,"x-clerk-user-id":"tech_pilot_1"}});expect(deny.status).toBe(403);
 });
});
