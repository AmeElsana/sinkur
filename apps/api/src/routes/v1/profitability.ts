import type { FastifyInstance } from "fastify";
import { and,desc,eq,sql } from "drizzle-orm";
import { customers,emailDocuments,invoices,invoiceLines,payments,jobs,type Db } from "@sinkur/db";
import { requireDispatcher } from "../../plugins/tenant-auth.js";
// Imported via package exports after shared schema integration.
import { jobCosts,jobCostAudit,jobCostCoverage } from "@sinkur/db";
const root="/v1/tenants/:tenantId/profitability";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const integer=(v:unknown,min=0):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=min&&v<=2147483647;
const clean=(v:unknown,max:number)=>typeof v==="string"&&v.trim()&&v.trim().length<=max?v.trim():null;
type Params={tenantId:string;id:string};
function parseManual(body:Record<string,unknown>){
 const description=clean(body.description,500);const category=body.category;
 if(!description||!["materials","labor","other"].includes(String(category)))return null;
 if(category==="labor"){
  if(!integer(body.minutes,1)||!integer(body.hourlyRateCents))return null;
  const amountCents=Math.round(body.minutes*body.hourlyRateCents/60);
  if(!integer(amountCents))return null;
  return {category:"labor",description,amountCents,minutes:body.minutes,hourlyRateCents:body.hourlyRateCents};
 }
 if(!integer(body.amountCents))return null;
 return {category:String(category),description,amountCents:body.amountCents,minutes:null,hourlyRateCents:null};
}
function billingSnapshot(rows:{id:string;status:string;currency:string}[], totals:Map<string,number>){
 return JSON.stringify(rows.map(i=>[i.id,["issued","partially_paid","paid"].includes(i.status)?"issued":i.status,i.currency,totals.get(i.id)??0]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
}
function groupByJob<T extends {jobId:string|null}>(rows:T[]){
 const map=new Map<string,T[]>();for(const row of rows){if(!row.jobId)continue;const list=map.get(row.jobId)??[];list.push(row);map.set(row.jobId,list);}return map;
}
export async function registerProfitability(app:FastifyInstance,db:Db){
 app.get<{Params:Params}>(root,async(req,reply)=>{
  if(!requireDispatcher(req.auth))return reply.code(403).send({error:"forbidden"});
  const {tenantId}=req.params;
  const [jobRows,invoiceRows,lines,settlements,costs,coverage,receipts,audit]=await Promise.all([
   db.select({id:jobs.id,status:jobs.status,customerId:jobs.customerId,customerName:customers.name,legacyWorkOrderRef:jobs.legacyWorkOrderRef,legacyDescription:jobs.legacyDescription}).from(jobs).innerJoin(customers,and(eq(customers.id,jobs.customerId),eq(customers.tenantId,tenantId))).where(eq(jobs.tenantId,tenantId)).orderBy(desc(jobs.updatedAt)),
   db.select().from(invoices).where(eq(invoices.tenantId,tenantId)),
   db.select().from(invoiceLines).where(eq(invoiceLines.tenantId,tenantId)),
   db.select().from(payments).where(and(eq(payments.tenantId,tenantId),eq(payments.status,"succeeded"))),
   db.select().from(jobCosts).where(eq(jobCosts.tenantId,tenantId)).orderBy(desc(jobCosts.createdAt)),
   db.select().from(jobCostCoverage).where(eq(jobCostCoverage.tenantId,tenantId)),
   db.select({id:emailDocuments.id,customerId:emailDocuments.customerId,orderRef:emailDocuments.orderRef,sourceName:emailDocuments.sourceName,subject:emailDocuments.subject,vendor:emailDocuments.vendor,amountCents:emailDocuments.amountCents,currency:emailDocuments.currency,reviewedAt:emailDocuments.reviewedAt}).from(emailDocuments).where(and(eq(emailDocuments.tenantId,tenantId),eq(emailDocuments.kind,"receipt"),eq(emailDocuments.currency,"USD"))),
   db.select().from(jobCostAudit).where(eq(jobCostAudit.tenantId,tenantId)).orderBy(desc(jobCostAudit.createdAt)),
  ]);
  const sumBy=(rows:{invoiceId:string;amountCents:number}[])=>{const m=new Map<string,number>();for(const r of rows)m.set(r.invoiceId,(m.get(r.invoiceId)??0)+r.amountCents);return m;};
  const bill=sumBy(lines),paid=sumBy(settlements);
  const native=new Set(jobRows.map(j=>j.id));
  const byInvoice=groupByJob(invoiceRows),byCost=groupByJob(costs),byAudit=groupByJob(audit),byCoverage=new Map(coverage.map(c=>[c.jobId,c])),byReceipt=new Map(receipts.map(r=>[r.id,r])),linkedReceipts=new Set(costs.filter(c=>c.receiptId&&!c.voidedAt).map(c=>c.receiptId));
  return { jobs:jobRows.map(j=>{
   const all=byInvoice.get(j.id)??[],issued=all.filter(i=>["issued","partially_paid","paid"].includes(i.status)&&i.currency==="USD");
   const billedCents=issued.reduce((s,i)=>s+(bill.get(i.id)??0),0);
   const openingPaidCents=issued.reduce((s,i)=>s+i.openingPaidCents,0);
   const liveCollectedCents=issued.reduce((s,i)=>s+(paid.get(i.id)??0),0);
   const collectedCents=openingPaidCents+liveCollectedCents;
   const outstandingCents=issued.reduce((s,i)=>s+Math.max(0,(bill.get(i.id)??0)-i.openingPaidCents-(paid.get(i.id)??0)),0);
   const entries=byCost.get(j.id)??[],active=entries.filter(c=>!c.voidedAt);
   const materialCents=active.filter(c=>c.category==="materials").reduce((n,c)=>n+c.amountCents,0),laborCents=active.filter(c=>c.category==="labor").reduce((n,c)=>n+c.amountCents,0),otherCents=active.filter(c=>c.category==="other").reduce((n,c)=>n+c.amountCents,0);
   const totalCostCents=materialCents+laborCents+otherCents;
   // Attestation is only valid if no invoice or payment activity occurred after confirmation.
   const attested=byCoverage.get(j.id),invoiceNew=attested&&attested.billingSnapshot!==billingSnapshot(all,bill);
   const changedReceipt=active.some(c=>{if(!c.receiptId)return false;const r=byReceipt.get(c.receiptId);return !r?.reviewedAt||r.amountCents!==c.amountCents;});
   const complete=Boolean(!changedReceipt&&attested&&attested.materials&&attested.labor&&attested.other&&attested.billing&&!invoiceNew&&j.status==="completed"&&!all.some(i=>i.status==="draft"||i.currency!=="USD"||!["draft","void","issued","partially_paid","paid"].includes(i.status)));
   const flags:string[]=[];
   if(changedReceipt)flags.push("Receipt source changed; reverse and relink");
   if(!attested?.materials)flags.push("Materials not reconciled");
   if(!attested?.labor)flags.push("Labor not reconciled");
   if(!attested?.other)flags.push("Other costs not reconciled");
   if(!attested?.billing||invoiceNew)flags.push("Billing completeness unconfirmed");
   if(j.status!=="completed")flags.push("Job not completed");
   if(all.some(i=>i.status==="draft"))flags.push("Draft invoice excluded");
   if(!issued.length)flags.push("No issued USD invoice");
   if(all.some(i=>i.currency!=="USD"||!["draft","void","issued","partially_paid","paid"].includes(i.status)))flags.push("Unsupported invoice excluded");
   return {...j,billedCents,openingPaidCents,liveCollectedCents,collectedCents,outstandingCents,materialCents,laborCents,otherCents,totalCostCents,marginCents:billedCents-totalCostCents,marginPercent:billedCents>0?(billedCents-totalCostCents)/billedCents*100:null,complete,flags,coverage:attested??null,costs:entries,audit:byAudit.get(j.id)??[]};
  }),receipts:receipts.filter(r=>r.reviewedAt&&r.amountCents!==null&&r.amountCents>=0&&!linkedReceipts.has(r.id)),unlinkedInvoiceCount:invoiceRows.filter(i=>!i.jobId||!native.has(i.jobId)).filter(i=>["issued","partially_paid","paid"].includes(i.status)).length};
 });
 app.post<{Params:Params;Body:Record<string,unknown>}>(root+"/costs",async(req,reply)=>{
  if(!requireDispatcher(req.auth))return reply.code(403).send({error:"forbidden"});
  const {tenantId}=req.params;const b=req.body??{},jobId=b.jobId,reason=clean(b.reason,500)??"Cost recorded";
  if(typeof jobId!=="string"||!uuid.test(jobId))return reply.code(400).send({error:"invalid_job"});
  const receiptId=b.receiptId;
  if(receiptId!=null&&(typeof receiptId!=="string"||!uuid.test(receiptId)))return reply.code(400).send({error:"invalid_receipt"});
  const manual=receiptId==null?parseManual(b):null;
  if(receiptId==null&&!manual)return reply.code(400).send({error:"invalid_cost",message:"Enter documented cost or labor duration and hourly rate."});
  const result=await db.transaction(async tx=>{
   await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${tenantId}))`);
   const [job]=await tx.select().from(jobs).where(and(eq(jobs.tenantId,tenantId),eq(jobs.id,jobId)));
   if(!job)return {status:404,body:{error:"job_not_found"}};
   let values=manual;
   if(typeof receiptId==="string"){
    const [r]=await tx.select().from(emailDocuments).where(and(eq(emailDocuments.tenantId,tenantId),eq(emailDocuments.id,receiptId)));
    if(!r||r.kind!=="receipt"||!r.reviewedAt||r.currency!=="USD"||!integer(r.amountCents))return {status:400,body:{error:"unconfirmed_receipt"}};
    if(r.customerId&&r.customerId!==job.customerId)return {status:409,body:{error:"receipt_customer_conflict"}};
    const duplicates=await tx.select().from(jobCosts).where(and(eq(jobCosts.tenantId,tenantId),eq(jobCosts.receiptId,receiptId)));
    if(duplicates.some(c=>!c.voidedAt))return {status:409,body:{error:"receipt_already_linked"}};
    values={category:b.category==="other"?"other":"materials",description:(r.vendor||r.subject||r.sourceName).slice(0,500),amountCents:r.amountCents,minutes:null,hourlyRateCents:null};
   }
   const [entry]=await tx.insert(jobCosts).values({tenantId,jobId,...values!,receiptId:typeof receiptId==="string"?receiptId:null}).returning();
   await tx.delete(jobCostCoverage).where(and(eq(jobCostCoverage.tenantId,tenantId),eq(jobCostCoverage.jobId,jobId)));
   await tx.insert(jobCostAudit).values({tenantId,jobId,entryId:entry!.id,action:"recorded",actorSubject:req.auth!.clerkUserId,reason,afterValues:entry});
   return {status:201,body:entry};
  });return reply.code(result.status).send(result.body);
 });
 app.patch<{Params:Params;Body:Record<string,unknown>}>(root+"/costs/:id",async(req,reply)=>{
  if(!requireDispatcher(req.auth))return reply.code(403).send({error:"forbidden"});
  const {tenantId,id}=req.params,b=req.body??{},reason=clean(b.reason,500),version=b.version;
  if(!uuid.test(id)||!integer(version,1)||!reason)return reply.code(400).send({error:"invalid_correction",message:"A reason and current version are required."});
  const voiding=b.void===true;
  const result=await db.transaction(async tx=>{
   await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${tenantId}))`);
   const [old]=await tx.select().from(jobCosts).where(and(eq(jobCosts.tenantId,tenantId),eq(jobCosts.id,id)));
   if(!old)return {status:404,body:{error:"not_found"}};
   if(old.version!==version||old.voidedAt)return {status:409,body:{error:"stale_or_voided"}};
   if(old.receiptId&&!voiding)return {status:409,body:{error:"receipt_immutable",message:"Reverse the receipt link, then link the corrected receipt."}};
   const manual=voiding?null:parseManual(b);
   if(!voiding&&!manual)return {status:400,body:{error:"invalid_cost"}};
   const [entry]=await tx.update(jobCosts).set({...(manual??{}),...(voiding?{voidedAt:new Date()}:{}),version:old.version+1,updatedAt:new Date()}).where(and(eq(jobCosts.id,id),eq(jobCosts.tenantId,tenantId))).returning();
   await tx.delete(jobCostCoverage).where(and(eq(jobCostCoverage.tenantId,tenantId),eq(jobCostCoverage.jobId,old.jobId)));
   await tx.insert(jobCostAudit).values({tenantId,jobId:old.jobId,entryId:id,action:voiding?"reversed":"corrected",actorSubject:req.auth!.clerkUserId,reason,beforeValues:old,afterValues:entry});
   return {status:200,body:entry};
  });return reply.code(result.status).send(result.body);
 });
 app.post<{Params:Params;Body:Record<string,unknown>}>(root+"/coverage",async(req,reply)=>{
  if(!requireDispatcher(req.auth))return reply.code(403).send({error:"forbidden"});
  const {tenantId}=req.params,b=req.body??{},jobId=b.jobId,reason=clean(b.reason,500);
  if(typeof jobId!=="string"||!uuid.test(jobId)||!reason||!["materials","labor","other","billing"].every(k=>typeof b[k]==="boolean"))return reply.code(400).send({error:"invalid_attestation"});
  const result=await db.transaction(async tx=>{
   await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${tenantId}))`);
   const [job]=await tx.select().from(jobs).where(and(eq(jobs.tenantId,tenantId),eq(jobs.id,jobId)));
   if(!job)return {status:404,body:{error:"not_found"}};
   const [prior]=await tx.select().from(jobCostCoverage).where(and(eq(jobCostCoverage.tenantId,tenantId),eq(jobCostCoverage.jobId,jobId)));
   const invoiceRows=await tx.select().from(invoices).where(and(eq(invoices.tenantId,tenantId),eq(invoices.jobId,jobId)));
   const totals=new Map<string,number>();
   for(const i of invoiceRows){const ls=await tx.select({amountCents:invoiceLines.amountCents}).from(invoiceLines).where(and(eq(invoiceLines.tenantId,tenantId),eq(invoiceLines.invoiceId,i.id)));totals.set(i.id,ls.reduce((n,l)=>n+l.amountCents,0));}
   const value={tenantId,jobId,billingSnapshot:billingSnapshot(invoiceRows,totals),materials:b.materials as boolean,labor:b.labor as boolean,other:b.other as boolean,billing:b.billing as boolean,confirmedBy:req.auth!.clerkUserId,confirmedAt:new Date()};
   await tx.insert(jobCostCoverage).values(value).onConflictDoUpdate({target:jobCostCoverage.jobId,set:value});
   await tx.insert(jobCostAudit).values({tenantId,jobId,action:"coverage_reviewed",actorSubject:req.auth!.clerkUserId,reason,beforeValues:prior??null,afterValues:value});
   return {status:200,body:value};
  });return reply.code(result.status).send(result.body);
 });
}
