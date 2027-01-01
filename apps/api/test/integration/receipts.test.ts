import { randomUUID } from "node:crypto";
import { createDb } from "@sinkur/db";
import { expect, it } from "vitest";
import { statement } from "../../src/lib/statement.js";

it("parses quoted CSV and OFX/QFX credits without rounding invalid decimals",()=>{
  expect(statement('Date,Amount,Reference,Description\r\n01/02/2025,"1,000.20",A,"House, unit 1"\r\n2025-01-02,-5,B,fee').deposits)
    .toEqual([{received:"2025-01-02",amount:100020,reference:"A",memo:"House, unit 1"}]);
  expect(statement("<OFX><CURDEF>USD<STMTTRN><DTPOSTED>20250201<TRNAMT>120.12<FITID>B</STMTTRN></OFX>").deposits[0]?.amount).toBe(12012);
  expect(()=>statement("Date,Amount,Reference\n2025-02-01,1.999,A")).toThrow();
});

it.runIf(process.env.RUN_INTEGRATION_TESTS && process.env.DATABASE_URL)("reconciles verified credits once, including multi-invoice advice, legacy cash races and reversals",async()=>{
  const db=createDb(process.env.DATABASE_URL!), q=db.$client;
  const t=randomUUID(), c=randomUUID(), a=randomUUID(), b=randomUUID(), mail=randomUUID();
  const base=(process.env.API_URL??"http://127.0.0.1:3001")+"/v1/tenants/"+t;
  const call=async(path:string,body?:object,role="admin")=>{
    const r=await fetch(base+path,{method:body?"POST":"GET",headers:{"content-type":"application/json","x-clerk-user-id":role,"idempotency-key":randomUUID()},body:body?JSON.stringify(body):undefined});
    return {status:r.status,body:await r.json()};
  };
  try{
    await q`insert into tenants(id,slug,name) values(${t},${t},'Fictional')`;
    for(const role of ["admin","technician","dispatcher"])await q`insert into staff_memberships(tenant_id,clerk_user_id,role) values(${t},${role},${role})`;
    await q`insert into customers(id,tenant_id,name) values(${c},${t},'Demo')`;
    for(const [id,label] of [[a,"INV-101"],[b,"INV-102"]] as const){
      await q`insert into invoices(id,tenant_id,customer_id,status,legacy_invoice_ref) values(${id},${t},${c},'issued',${label})`;
      await q`insert into invoice_lines(tenant_id,invoice_id,description,amount_cents) values(${t},${id},'Fixture',10000)`;
    }
    await q`insert into mailbox_messages(id,tenant_id,mailbox_address,mail_key,subject,body,source_folder)
      values(${mail},${t},'office@example.test','abc','Remittance advice','INV-101 and INV-102','INBOX')`;
    const file={source:"Bank",file:"Date,Amount,Reference,Description\n2025-01-01,125,DEP-5,Demo"};
    expect((await call("/receipts",undefined,"technician")).status).toBe(403);
    expect((await call("/receipts/instructions",{instructions:"Call us for ACH"},"dispatcher")).status).toBe(403);
    expect((await call("/receipts/instructions",{instructions:"Call us for ACH"})).status).toBe(200);
    expect((await call("/receipts/import",file)).body.imported).toBe(1);
    expect((await call("/receipts/import",file)).body.duplicates).toBe(1);
    expect((await call("/receipts/import",{...file,file:file.file.replace("125","250")})).status).toBe(409);
    const workspace=(await call("/receipts")).body;
    expect(workspace.advice[0].invoiceIds.sort()).toEqual([a,b].sort());
    const id=workspace.receipts[0].id;
    const post={id,method:"ach",verified:true,payer:"Demo",evidence:mail,allocations:[{invoiceId:a,cents:10000},{invoiceId:b,cents:2500}]};
    for(const bad of [{evidence:randomUUID()},{verified:false},{allocations:[{invoiceId:a,cents:12500}]},{allocations:[{invoiceId:a,cents:5000}]}]){
      expect((await call("/receipts/post",{...post,...bad})).status).toBe(409);
    }
    expect(await q`select * from payments where tenant_id=${t}`).toHaveLength(0);
    const results=await Promise.all([call("/receipts/post",post),call("/receipts/post",post)]);
    expect(results.map(r=>r.status).sort()).toEqual([200,409]);
    expect((await call("/receipts")).body.invoices[0].balance).toBe(7500);
    const reverse={id,reason:"Returned credit"};
    expect((await call("/receipts/reverse",reverse,"dispatcher")).status).toBe(403);
    expect((await call("/receipts/reverse",reverse)).status).toBe(200);
    expect((await call("/receipts/reverse",reverse)).status).toBe(409);
    expect((await call("/receipts")).body.invoices).toHaveLength(2);
    const manual={verified:true,payer:"Demo",amount:500,source:"Office",received:"2025-01-01",allocations:[{invoiceId:a,cents:500}]};
    for(const method of ["check","wire","cash","ach"]){
      const response=await call("/receipts/post",{...manual,method,reference:"fixture-"+method});
      expect(response.status,JSON.stringify(response.body)).toBe(200);
    }
    const race=await Promise.all([
      call("/receipts/post",{...manual,method:"cash",reference:"Shared"}),
      call("/payments",{method:"cash",receiptReference:"shared",invoiceId:a,amountCents:500})
    ]);
    expect(race.filter(r=>r.status===409)).toHaveLength(1);
    expect(await q`select * from payments where tenant_id=${t} and status='succeeded'`).toHaveLength(5);
  }finally{
    for(const table of ["payment_attempts","payments","invoices","customers","tenants"]){
      if(table==="tenants")await q`delete from tenants where id=${t}`;
      else await q`delete from ${q(table)} where tenant_id=${t}`;
    }
    await q.end();
  }
});
