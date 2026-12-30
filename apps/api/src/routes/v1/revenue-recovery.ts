import type { FastifyInstance } from "fastify";
import { and, eq, sql, desc } from "drizzle-orm";
import { customers, estimates, estimateVersions, invoices, invoiceLines, jobs, payments, mailboxMessages, type Db } from "@sinkur/db";
import { requireAdmin,requireDispatcher } from "../../plugins/tenant-auth.js";
import { analyzeMailbox } from "../../lib/mailbox-analysis.js";
import { recordTimeline } from "../../lib/timeline.js";
import { dateOnly, isDateOnly, invoiceRecoveryState, estimateRecoveryState } from "../../lib/revenue-recovery.js";
const isId=(s:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
export async function registerRevenueRecovery(app: FastifyInstance, db: Db) {
 const root="/v1/tenants/:tenantId/revenue-recovery";
 app.get<{Params:{tenantId:string};Querystring:{thresholdDays?:string}}>(root, async (request,reply)=>{
  if(!requireDispatcher(request.auth))return reply.code(403).send({error:"forbidden"});
  const {tenantId}=request.params;const days=request.query.thresholdDays===undefined?7:Number(request.query.thresholdDays);
  if(!Number.isInteger(days)||days<1||days>365)return reply.code(400).send({error:"invalid_threshold"});
  const now=new Date(),asOf=dateOnly(now);
  const [customerRows,jobRows,invRows,lineTotals,payTotals,sentRows,versions]=await Promise.all([
   db.select({id:customers.id,name:customers.name}).from(customers).where(eq(customers.tenantId,tenantId)),
   db.select().from(jobs).where(and(eq(jobs.tenantId,tenantId),eq(jobs.status,"completed"))).orderBy(desc(jobs.updatedAt)),
   db.select().from(invoices).where(eq(invoices.tenantId,tenantId)),
   db.select({invoiceId:invoiceLines.invoiceId,total:sql<number>`coalesce(sum(${invoiceLines.amountCents}),0)`.mapWith(Number)}).from(invoiceLines).where(eq(invoiceLines.tenantId,tenantId)).groupBy(invoiceLines.invoiceId),
   db.select({invoiceId:payments.invoiceId,paid:sql<number>`coalesce(sum(${payments.amountCents}),0)`.mapWith(Number)}).from(payments).where(and(eq(payments.tenantId,tenantId),eq(payments.status,"succeeded"))).groupBy(payments.invoiceId),
   db.select().from(estimates).where(and(eq(estimates.tenantId,tenantId),eq(estimates.status,"sent"))).orderBy(desc(estimates.createdAt)),
   db.select().from(estimateVersions).where(eq(estimateVersions.tenantId,tenantId)).orderBy(desc(estimateVersions.version),desc(estimateVersions.createdAt)),
  ]);
  const names=new Map(customerRows.map(c=>[c.id,c.name])), totals=new Map(lineTotals.map(l=>[l.invoiceId,l.total])), paid=new Map(payTotals.map(p=>[p.invoiceId,p.paid]));
  const liveInvoices=new Map<string,string[]>(),drafts=new Map<string,string[]>();
  for(const i of invRows){if(!i.jobId||i.status==="void")continue;const map=i.status==="draft"?drafts:liveInvoices;map.set(i.jobId,[...(map.get(i.jobId)??[]),i.id]);}
  const unbilledJobs=jobRows.filter(j=>!liveInvoices.has(j.id)).map(j=>({id:j.id,customerId:j.customerId,customerName:names.get(j.customerId)??"Unknown",reference:j.legacyWorkOrderRef,description:j.legacyDescription,legacyHistorical:j.legacyHistorical,serviceDate:j.legacyServiceDate,dateSource:j.legacyHistorical?"historical_source":"record_updated_at",updatedAt:j.updatedAt,draftInvoiceIds:drafts.get(j.id)??[],amountCents:null,reason:j.legacyHistorical?"Historical completion; verify whether already billed outside Sinkur":"No issued invoice linked to completed job; verify scope before billing"}));
  const outstandingInvoices=invRows.filter(i=>i.status!=="draft"&&i.status!=="void").map(i=>({id:i.id,customerId:i.customerId,customerName:names.get(i.customerId)??"Unknown",jobId:i.jobId,reference:i.legacyInvoiceRef,currency:i.currency,dueDate:i.dueDate,dueDateVerifiedAt:i.dueDateVerifiedAt,issuedAt:i.issuedAt??i.legacyInvoiceDate,totalCents:totals.get(i.id)??0,paidCents:i.openingPaidCents+(paid.get(i.id)??0),...invoiceRecoveryState(totals.get(i.id)??0,i.openingPaidCents,paid.get(i.id)??0,i.dueDate,Boolean(i.dueDateVerifiedAt),asOf)})).filter(i=>i.balanceCents>0).sort((a,b)=>b.balanceCents-a.balanceCents);
  const latest=new Map<string,number>();for(const v of versions){if(!latest.has(v.estimateId))latest.set(v.estimateId,v.totalCents);}
  const sentEstimates=sentRows.map(e=>({id:e.id,customerId:e.customerId,customerName:names.get(e.customerId)??"Unknown",sentAt:e.sentAt,lastFollowedUpAt:e.lastFollowedUpAt,totalCents:latest.get(e.id)??null,...estimateRecoveryState(e.sentAt,e.lastFollowedUpAt,now,days)})).filter(e=>e.state!=="recent");
  const outstandingByCurrency:Record<string,{outstandingCents:number;overdueCents:number}>={};
  for(const i of outstandingInvoices){const x=outstandingByCurrency[i.currency]??={outstandingCents:0,overdueCents:0};x.outstandingCents+=i.balanceCents;if(i.state==="overdue")x.overdueCents+=i.balanceCents;}
  // A completed email thread without billing evidence is a potential gap, never a verified debt.
  const mailboxGaps:{account:string;key:string;title:string;reference:string|null;customerName:string|null;lastAt:string|null}[]=[];
  if(requireAdmin(request.auth)){
   const messages=await db.select().from(mailboxMessages).where(eq(mailboxMessages.tenantId,tenantId));
   const byId=new Map(messages.map(m=>[m.id,m]));
   for(const candidate of analyzeMailbox(messages)){
    if(candidate.status!=="completed"||candidate.publishedJobId||candidate.publishedConflict)continue;
    const sources=candidate.messageIds.map(id=>byId.get(id)).filter(Boolean);
    if(!sources.length||sources.some(m=>/\b(?:invoice| bill(?:ed|ing)?|paid|payment|receipt)\b/i.test(m!.subject+" "+m!.body)||m!.attachmentNames.some(name=>/invoice|receipt|bill/i.test(name))))continue;
    mailboxGaps.push({account:sources[0]!.mailboxAddress,key:candidate.key,title:candidate.title,reference:candidate.orderRef,customerName:candidate.customer?.name||candidate.customer?.email||null,lastAt:candidate.lastAt});
   }
  }
  return {asOf,thresholdDays:days,unbilledJobs,outstandingInvoices,sentEstimates,outstandingByCurrency,mailboxGapCount:mailboxGaps.length,mailboxGaps:mailboxGaps.slice(0,100)};
 });
 app.patch<{Params:{tenantId:string;invoiceId:string};Body:{dueDate?:unknown}}>(root+"/invoices/:invoiceId/due-date",async(request,reply)=>{
  if(!requireDispatcher(request.auth))return reply.code(403).send({error:"forbidden"});
  const {tenantId,invoiceId}=request.params,dueDate=request.body?.dueDate;
  if(!isId(invoiceId))return reply.code(400).send({error:"invalid_id"});
  if(dueDate!==null&&!isDateOnly(dueDate))return reply.code(400).send({error:"invalid_due_date",message:"Enter a verified YYYY-MM-DD due date, or clear it."});
  const [row]=await db.select().from(invoices).where(and(eq(invoices.tenantId,tenantId),eq(invoices.id,invoiceId)));
  if(!row)return reply.code(404).send({error:"not_found"});
  if(row.status==="draft"||row.status==="void")return reply.code(409).send({error:"not_collectible"});
  const verifiedAt=dueDate===null?null:new Date();
  await db.transaction(async tx=>{
   await tx.update(invoices).set({dueDate,dueDateVerifiedAt:verifiedAt}).where(and(eq(invoices.tenantId,tenantId),eq(invoices.id,invoiceId)));
   await recordTimeline(tx as unknown as Db,{tenantId,aggregateType:"customer",aggregateId:row.customerId,eventType:"invoice_due_date_reviewed",actorSubject:request.auth!.clerkUserId,payload:{invoiceId,previousDueDate:row.dueDate,dueDate}});
  });
  return {invoiceId,dueDate,dueDateVerifiedAt:verifiedAt};
 });
 app.post<{Params:{tenantId:string;estimateId:string};Body:{followedUp?:unknown}}>(root+"/estimates/:estimateId/follow-up",async(request,reply)=>{
  if(!requireDispatcher(request.auth))return reply.code(403).send({error:"forbidden"});
  if(request.body?.followedUp!==true)return reply.code(400).send({error:"confirm_follow_up",message:"Confirm a follow-up was actually completed outside Sinkur."});
  const {tenantId,estimateId}=request.params;
  if(!isId(estimateId))return reply.code(400).send({error:"invalid_id"});
  const [row]=await db.select().from(estimates).where(and(eq(estimates.tenantId,tenantId),eq(estimates.id,estimateId)));
  if(!row)return reply.code(404).send({error:"not_found"});
  if(row.status!=="sent")return reply.code(409).send({error:"not_sent"});
  const now=new Date();
  await db.transaction(async tx=>{
   await tx.update(estimates).set({lastFollowedUpAt:now}).where(and(eq(estimates.tenantId,tenantId),eq(estimates.id,estimateId)));
   await recordTimeline(tx as unknown as Db,{tenantId,aggregateType:"customer",aggregateId:row.customerId,eventType:"estimate_follow_up_recorded",actorSubject:request.auth!.clerkUserId,payload:{estimateId,followedUpAt:now.toISOString()}});
  });
  return {estimateId,lastFollowedUpAt:now};
 });
}
