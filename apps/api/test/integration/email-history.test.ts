import {describe,it,expect} from "vitest";
const b=process.env.API_URL??"http://127.0.0.1:3001",tenant=process.env.DEV_TENANT_ID,root=`${b}/v1/tenants/${tenant}`,emailRoot=root+"/email-workspace";
const headers={"content-type":"application/json","x-clerk-user-id":"user_bootstrap_admin","x-role":"admin"};
const post=(path:string,body:unknown,h=headers)=>fetch(path,{method:"POST",headers:h,body:JSON.stringify(body)});
describe.runIf(Boolean(tenant&&process.env.RUN_INTEGRATION_TESTS))("historical email migration",()=>{
 it("publishes jobs and opening invoices exactly once; preserves outstanding balance without fake payment or job",async()=>{
  const tag=Date.now(),name="History Client "+tag,ref="WO-"+tag,invoiceRef="INV-"+tag,unlinkedRef="INV-"+tag+"-B";
  const created=await (await post(root+"/customers",{name,email:`history-${tag}@example.invalid`})).json();
  const texts=[
   ["work-order.txt",`Work order: ${ref}\nCustomer: ${name}\nStatus: Completed\nService date: 2025-02-03\nDescription: Installed valve`],
   ["invoice.txt",`Invoice: ${invoiceRef}\nWork order: ${ref}\nInvoice date: 2025-02-04\nGrand total: USD 250.00\nAmount paid: USD 100.00\nBalance due: USD 150.00`],
   ["unlinked.txt",`Invoice: ${unlinkedRef}\nInvoice date: 2025-01-01\nGrand total: USD 90.00\nBalance due: USD 90.00`],
  ];
  const imported=await post(emailRoot+"/import",{files:texts.map(([name,text])=>({name,data:Buffer.from(text!).toString("base64")}))});expect(imported.status).toBe(200);
  const docs=(await (await fetch(emailRoot,{headers})).json()).documents;
  const jd=docs.find((d:any)=>d.orderRef===ref&&d.kind==="work_order"),idoc=docs.find((d:any)=>d.invoiceRef===invoiceRef),orphan=docs.find((d:any)=>d.invoiceRef===unlinkedRef);
  expect(idoc).toMatchObject({kind:"invoice",amountCents:25000,balanceDueCents:15000,currency:"USD"});
  const publish=emailRoot+"/history/publish";
  const work={documentId:jd.id,customerId:created.id,kind:"job",reference:ref,eventDate:"2025-02-03",status:"completed",description:"Installed valve"};
  const jobRes=await post(publish,work);expect(jobRes.status).toBe(201);const job=await jobRes.json();
  expect(await (await post(publish,work)).json()).toMatchObject({id:job.id,created:false});
  expect((await post(publish,{...work,description:"Different scope"})).status).toBe(409);
  const importedJob=await (await fetch(root+"/jobs/"+job.id,{headers})).json();expect(importedJob).toMatchObject({legacyHistorical:true,status:"completed",legacyWorkOrderRef:ref});
  expect((await post(root+"/invoices/draft",{jobId:job.id},{...headers,"idempotency-key":"legacy-"+tag})).status).toBe(409);
  const inv={documentId:idoc.id,customerId:created.id,kind:"invoice",reference:invoiceRef,eventDate:"2025-02-04",status:"opening",totalCents:25000,balanceDueCents:15000,currency:"USD",orderRef:ref};
  const invoiceRes=await post(publish,inv);expect(invoiceRes.status).toBe(201);const invoice=await invoiceRes.json();
  expect(await (await post(publish,inv)).json()).toMatchObject({id:invoice.id,created:false});
  expect((await post(publish,{...inv,balanceDueCents:13000})).status).toBe(409);
  expect(await (await fetch(root+"/invoices/"+invoice.id,{headers})).json()).toMatchObject({jobId:job.id,legacyInvoiceRef:invoiceRef,status:"partially_paid",openingPaidCents:10000});
  expect(await (await fetch(root+"/invoices/"+invoice.id+"/payments",{headers})).json()).toMatchObject({items:[],totalCents:25000,paidCents:10000,balanceDueCents:15000});
  const opening={...inv,documentId:orphan.id,reference:unlinkedRef,eventDate:"2025-01-01",totalCents:9000,balanceDueCents:9000,orderRef:null};
  const openingRes=await post(publish,opening);expect(openingRes.status).toBe(201);const openingId=(await openingRes.json()).id;
  expect(await (await fetch(root+"/invoices/"+openingId,{headers})).json()).toMatchObject({jobId:null,status:"issued",legacyInvoiceRef:unlinkedRef});
  const over=await post(root+"/payments",{invoiceId:invoice.id,method:"cash",amountCents:20000,receiptReference:"over-"+tag},{...headers,"idempotency-key":"over-"+tag});expect(over.status).toBe(409);
  const settle=await post(root+"/payments",{invoiceId:invoice.id,method:"cash",receiptReference:"pay-"+tag},{...headers,"idempotency-key":"pay-"+tag});expect(settle.status).toBe(201);
  expect(await (await fetch(root+"/invoices/"+invoice.id+"/payments",{headers})).json()).toMatchObject({paidCents:25000,balanceDueCents:0});
  const bad=await post(publish,{...opening},{...headers,"x-clerk-user-id":"tech_pilot_1","x-role":"admin"});expect(bad.status).toBe(403);
  const unlinkedPay=await post(root+"/payments",{invoiceId:openingId,method:"cash",receiptReference:"open-"+tag},{...headers,"idempotency-key":"open-"+tag});expect(unlinkedPay.status).toBe(201);
  expect(await (await fetch(root+"/invoices/"+openingId+"/payments",{headers})).json()).toMatchObject({balanceDueCents:0});
 });
});
