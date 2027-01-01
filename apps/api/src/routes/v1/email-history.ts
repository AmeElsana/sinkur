import type { FastifyInstance } from "fastify";
import { invoiceNumberFree } from "../../lib/invoice-numbering.js";
import { and, eq, desc, sql } from "drizzle-orm";
import { customers, emailDocuments, jobs, properties, invoices, invoiceLines, type Db } from "@sinkur/db";
import { requireAdmin } from "../../plugins/tenant-auth.js";
import { recordTimeline } from "../../lib/timeline.js";
import { invoiceTotalCents } from "../../lib/invoice-balance.js";

const root="/v1/tenants/:tenantId/email-workspace/history";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const normalizeRef=(x:unknown)=>typeof x==="string"&&x.trim().length>0&&x.trim().length<=80?x.trim().toUpperCase().replace(/\s+/g,"-"):null;
const amount=(v:unknown):v is number=>typeof v==="number"&&Number.isInteger(v)&&v>=0&&v<=2147483647;
function date(v:unknown):Date|null|undefined {
  if(v===null||v==="")return null;
  if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v))return undefined;
  const d=new Date(v);return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v?d:undefined;
}
type Body={
 documentId:string;customerId:string;kind:"job"|"invoice";reference:string;eventDate:string|null;
 status?:string;description?:string;totalCents?:number;balanceDueCents?:number;currency?:string;jobId?:string|null;orderRef?:string|null;
};
type Params={tenantId:string};
export async function registerEmailHistory(app:FastifyInstance,db:Db){
 app.get<{Params:Params}>(root,async(req,reply)=>{
   if(!requireAdmin(req.auth))return reply.code(403).send({error:"admin_required"});
   const {tenantId}=req.params;
   const [directory,jobList]=await Promise.all([
     db.select({id:customers.id,name:customers.name,email:customers.email}).from(customers).where(eq(customers.tenantId,tenantId)).orderBy(customers.name),
     db.select({id:jobs.id,customerId:jobs.customerId,legacyWorkOrderRef:jobs.legacyWorkOrderRef,status:jobs.status,line1:properties.line1,unit:properties.unit})
       .from(jobs).leftJoin(properties, and(eq(properties.id,jobs.propertyId),eq(properties.tenantId,tenantId),eq(properties.customerId,jobs.customerId)))
       .where(eq(jobs.tenantId,tenantId)).orderBy(desc(jobs.createdAt))
   ]);
   return {customers:directory,jobs:jobList};
 });
 app.post<{Params:Params;Body:Body}>(root+"/publish",async(req,reply)=>{
   if(!requireAdmin(req.auth))return reply.code(403).send({error:"admin_required"});
   const b=req.body; const ref=normalizeRef(b?.reference); const when=date(b?.eventDate);
   if(!b||!uuid.test(b.documentId??"")||!uuid.test(b.customerId??"")||!ref||when===undefined||!["job","invoice"].includes(b.kind))return reply.code(400).send({error:"invalid_history",message:"Select a valid source, customer, reference and date (or leave date unknown)."});
   const {tenantId}=req.params, actorSubject=req.auth!.clerkUserId;
   if(b.kind==="job"&&(!["unscheduled","completed","canceled"].includes(b.status??"")||typeof b.description!=="string"||b.description.trim().length>500||!b.description.trim()||
       (b.status!=="unscheduled"&&when&&when.getTime()>Date.now())))return reply.code(400).send({error:"invalid_job",message:"Confirm an explicit work-order status and description; a past job cannot have a future service date."});
   if(b.kind==="invoice"&&(!amount(b.totalCents)||b.totalCents<=0||!amount(b.balanceDueCents)||b.balanceDueCents>b.totalCents||b.currency!=="USD"||!["opening","void"].includes(b.status??"")||(b.status==="void"&&b.balanceDueCents!==0)||
       (b.jobId!=null&&!uuid.test(b.jobId))))return reply.code(400).send({error:"invalid_invoice",message:"Confirm USD original total and remaining balance; non-USD invoices stay staged, and a void invoice must have zero balance."});
   const result=await db.transaction(async tx=>{
     await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${tenantId}))`);
     const [doc]=await tx.select().from(emailDocuments).where(and(eq(emailDocuments.tenantId,tenantId),eq(emailDocuments.id,b.documentId)));
     const [customer]=await tx.select({id:customers.id}).from(customers).where(and(eq(customers.tenantId,tenantId),eq(customers.id,b.customerId)));
     if(!doc||!customer)return {status:404,body:{error:"not_found",message:"Source or customer not found in this workspace."}};
     if(doc.customerId&&doc.customerId!==b.customerId)return {status:409,body:{error:"client_conflict",message:"This source is already linked to a different customer."}};
     const provenance={source:"email_migration",documentId:doc.id,reference:ref,sourceDate:when?.toISOString()??null};
     if(b.kind==="job"){
       if(doc.legacyInvoiceId)return {status:409,body:{error:"type_conflict",message:"This source is already published as an invoice."}};
       if(doc.legacyJobId){const [published]=await tx.select().from(jobs).where(and(eq(jobs.id,doc.legacyJobId),eq(jobs.tenantId,tenantId)));if(published?.legacyWorkOrderRef===ref&&published.customerId===b.customerId&&doc.progress===(b.status==="completed"?"completed":b.status==="canceled"?"canceled":"not_started")&&doc.documentDescription===b.description?.trim()&&doc.documentDate?.toISOString()===when?.toISOString())return {status:200,body:{id:published.id,created:false,type:"job"}};return {status:409,body:{error:"source_conflict"}};}
       const [existing, another] = await tx.select().from(jobs).where(and(eq(jobs.tenantId,tenantId),eq(jobs.customerId,b.customerId),eq(jobs.legacyWorkOrderRef,ref))).limit(2);
       if (another) return {status:409, body:{error:"reference_conflict", message:"Several units share this work order. Review the individual jobs before importing."}};
       // The inbox form confirms a customer and reference, but no property.
       // Even one existing unit is not proof that this document belongs to it.
       if (existing?.propertyId) return {status:409, body:{error:"property_review_required", message:"This work order already has a property. Check its address and unit in Jobs before linking more work."}};
       const desc=b.description!.trim();
       if(existing&&(existing.status!==b.status||existing.legacyDescription!==desc||existing.legacyServiceDate?.toISOString()!==(when?.toISOString())))return {status:409,body:{error:"reference_conflict",message:"This work-order reference already exists with different facts. Review the existing job instead of overwriting it."}};
       const job=existing??(await tx.insert(jobs).values({tenantId,customerId:b.customerId,type:"service_call",status:b.status!,legacyWorkOrderRef:ref,legacyHistorical:b.status!=="unscheduled",legacyDescription:desc,legacyServiceDate:when,createdAt:when??new Date()}).returning())[0]!;
       if(!existing)for(const aggregate of [{aggregateType:"job" as const,aggregateId:job.id},{aggregateType:"customer" as const,aggregateId:b.customerId}])await recordTimeline(tx as unknown as Db,{tenantId,...aggregate,eventType:"historical_job_imported",actorSubject,payload:{...provenance,jobId:job.id,status:job.status,description:desc}});
       await tx.update(emailDocuments).set({customerId:b.customerId,legacyJobId:job.id,kind:"work_order",orderRef:ref,documentDate:when,documentDescription:desc,progress:b.status==="completed"?"completed":b.status==="canceled"?"canceled":"not_started",reviewedAt:new Date(),reviewedBy:actorSubject}).where(and(eq(emailDocuments.tenantId,tenantId),eq(emailDocuments.id,doc.id)));
       return {status:existing?200:201,body:{id:job.id,created:!existing,type:"job"}};
     }
     if(doc.legacyJobId)return {status:409,body:{error:"type_conflict",message:"This source is already published as a job."}};
     if(doc.legacyInvoiceId){const [published]=await tx.select().from(invoices).where(and(eq(invoices.tenantId,tenantId),eq(invoices.id,doc.legacyInvoiceId)));if(published?.legacyInvoiceRef===ref&&published.customerId===b.customerId&&doc.amountCents===b.totalCents&&doc.balanceDueCents===b.balanceDueCents&&doc.documentDate?.toISOString()===when?.toISOString()&&(doc.invoiceStatus==="void")===(b.status==="void"))return {status:200,body:{id:published.id,created:false,type:"invoice"}};return {status:409,body:{error:"source_conflict"}};}
     let jobId=b.jobId??null;
     const orderRef=normalizeRef(b.orderRef);
     if (!jobId && orderRef) {
       const [match, another] = await tx.select({id:jobs.id}).from(jobs).where(and(eq(jobs.tenantId,tenantId),eq(jobs.customerId,b.customerId),eq(jobs.legacyWorkOrderRef,orderRef))).limit(2);
       if (another) return {status:409, body:{error:"job_conflict", message:"Several units share this work order. Select the correct job for the invoice."}};
       jobId = match?.id ?? null;
     }
     if(jobId){const [job]=await tx.select().from(jobs).where(and(eq(jobs.tenantId,tenantId),eq(jobs.id,jobId),eq(jobs.customerId,b.customerId)));if(!job)return {status:409,body:{error:"job_conflict",message:"Invoice job does not belong to this customer."}};}
     const total=b.totalCents!,balance=b.balanceDueCents!,openingPaid=b.status==="void"?0:total-balance;
     const status=b.status==="void"?"void":balance===0?"paid":openingPaid>0?"partially_paid":"issued";
     const [existing]=await tx.select().from(invoices).where(and(eq(invoices.tenantId,tenantId),eq(invoices.customerId,b.customerId),eq(invoices.legacyInvoiceRef,ref)));
     if(existing&&(existing.openingPaidCents!==openingPaid||existing.currency!=="USD"||existing.jobId!==jobId||existing.legacyInvoiceDate?.toISOString()!==when?.toISOString()||await invoiceTotalCents(tx as unknown as Db,tenantId,existing.id)!==total||(existing.status==="void")!==(status==="void")))return {status:409,body:{error:"reference_conflict",message:"This invoice reference already exists with different opening facts. Review it without overwriting live balances."}};
     const invoice=existing??(await tx.insert(invoices).values({tenantId,customerId:b.customerId,jobId,legacyInvoiceRef:ref,...(await invoiceNumberFree(tx,tenantId,ref)?{number:ref,numberSource:"imported"}:{}),legacyInvoiceDate:when,openingPaidCents:openingPaid,currency:"USD",status,createdAt:when??new Date(),issuedAt:when}).returning())[0]!;
     if(!existing){
       await tx.insert(invoiceLines).values({tenantId,invoiceId:invoice.id,description:"Original invoice total (imported snapshot)",amountCents:total});
       await recordTimeline(tx as unknown as Db,{tenantId,aggregateType:"customer",aggregateId:b.customerId,eventType:"opening_invoice_imported",actorSubject,payload:{...provenance,invoiceId:invoice.id,jobId,totalCents:total,openingBalanceCents:balance,openingPaidCents:openingPaid,currency:"USD",status}});
       if(jobId)await recordTimeline(tx as unknown as Db,{tenantId,aggregateType:"job",aggregateId:jobId,eventType:"opening_invoice_imported",actorSubject,payload:{...provenance,invoiceId:invoice.id,totalCents:total,openingBalanceCents:balance,currency:"USD",status}});
     }
     await tx.update(emailDocuments).set({customerId:b.customerId,legacyInvoiceId:invoice.id,kind:"invoice",invoiceRef:ref,orderRef,amountCents:total,balanceDueCents:balance,currency:"USD",invoiceStatus:status,documentDate:when,progress:null,reviewedAt:new Date(),reviewedBy:actorSubject}).where(and(eq(emailDocuments.tenantId,tenantId),eq(emailDocuments.id,doc.id)));
     return {status:existing?200:201,body:{id:invoice.id,created:!existing,type:"invoice"}};
   });
   return reply.code(result.status).send(result.body);
 });
}
