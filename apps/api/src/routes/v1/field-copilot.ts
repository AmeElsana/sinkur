import type { FastifyInstance,FastifyRequest } from "fastify";
import { and,eq,desc,ne } from "drizzle-orm";
import { fieldCopilotReports, jobs, jobAssignments, invoices, customers, type Db } from "@sinkur/db";
import { requireDispatcher } from "../../plugins/tenant-auth.js";
import { recordTimeline } from "../../lib/timeline.js";
import { parseReport,invoicePreview } from "../../lib/field-copilot.js";
const root="/v1/tenants/:tenantId/field-copilot";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Params={tenantId:string;jobId:string;reportId:string};
const draftLocks=new Set<string>();
export async function registerFieldCopilot(app:FastifyInstance,db:Db){
 async function accessible(req:FastifyRequest<{Params:Params}>){
  const {tenantId,jobId}=req.params;
  if(!req.auth||!uuid.test(jobId))return null;
  const [job]=await db.select().from(jobs).where(and(eq(jobs.id,jobId),eq(jobs.tenantId,tenantId)));
  if(!job)return null;
  if(requireDispatcher(req.auth))return job;
  if(req.auth.role!=="technician")return null;
  const [assigned]=await db.select({id:jobAssignments.id}).from(jobAssignments).where(and(eq(jobAssignments.tenantId,tenantId),eq(jobAssignments.jobId,jobId),eq(jobAssignments.technicianClerkUserId,req.auth.clerkUserId),eq(jobAssignments.active,true)));
  return assigned?job:null;
 }
 app.get<{Params:Params}>(root+"/jobs",async(req,reply)=>{
  const {tenantId}=req.params;const auth=req.auth;
  if(!auth||(!requireDispatcher(auth)&&auth.role!=="technician"))return reply.code(403).send({error:"forbidden"});
  const rows=await db.select({id:jobs.id,status:jobs.status,customer:customers.name,reference:jobs.legacyWorkOrderRef}).from(jobs).innerJoin(customers,and(eq(customers.id,jobs.customerId),eq(customers.tenantId,tenantId))).where(and(eq(jobs.tenantId,tenantId),eq(jobs.legacyHistorical,false))).orderBy(desc(jobs.updatedAt));
  if(requireDispatcher(auth))return {items:rows,role:auth.role};
  const assigned=await db.select({id:jobAssignments.jobId}).from(jobAssignments).where(and(eq(jobAssignments.tenantId,tenantId),eq(jobAssignments.technicianClerkUserId,auth.clerkUserId),eq(jobAssignments.active,true)));
  const ids=new Set(assigned.map(r=>r.id));return {items:rows.filter(r=>ids.has(r.id)),role:auth.role};
 });
 app.get<{Params:Params}>(root+"/jobs/:jobId",async(req,reply)=>{
  const job=await accessible(req);if(!job)return reply.code(403).send({error:"forbidden"});
  const {tenantId,jobId}=req.params;
  const reports=await db.select().from(fieldCopilotReports).where(and(eq(fieldCopilotReports.tenantId,tenantId),eq(fieldCopilotReports.jobId,jobId))).orderBy(desc(fieldCopilotReports.confirmedAt));
  return {job:{id:job.id,status:job.status,legacyHistorical:job.legacyHistorical},role:req.auth!.role,reports:reports.map(r=>({...r,preview:invoicePreview(r.billableLines)}))};
 });
 app.post<{Params:Params;Body:unknown}>(root+"/jobs/:jobId/reports",{bodyLimit:7*1024*1024},async(req,reply)=>{
  const job=await accessible(req);if(!job)return reply.code(403).send({error:"forbidden"});
  if(job.legacyHistorical||job.status==="cancelled"||job.status==="canceled")return reply.code(409).send({error:"Job is not eligible for a new field report."});
  let b:ReturnType<typeof parseReport>;try{b=parseReport(req.body);}catch(e){return reply.code(400).send({error:e instanceof Error?e.message:"Invalid report"});}
  const {tenantId,jobId}=req.params;const authorSubject=req.auth!.clerkUserId;
  const result=await db.transaction(async tx=>{
   const [r]=await tx.insert(fieldCopilotReports).values({tenantId,jobId,authorSubject,submissionKey:b.submissionKey,notes:b.notes,billableLines:b.lines,photos:b.photos}).onConflictDoNothing().returning();
   if(!r){
    const [existing]=await tx.select().from(fieldCopilotReports).where(and(eq(fieldCopilotReports.tenantId,tenantId),eq(fieldCopilotReports.jobId,jobId),eq(fieldCopilotReports.authorSubject,authorSubject),eq(fieldCopilotReports.submissionKey,b.submissionKey)));
    if(!existing||existing.notes!==b.notes||!existing.billableLines.every((l,i)=>l.kind===b.lines[i]?.kind&&l.description===b.lines[i]?.description&&l.quantity===b.lines[i]?.quantity&&l.unitPriceCents===b.lines[i]?.unitPriceCents)||existing.billableLines.length!==b.lines.length||!existing.photos.every((p,i)=>p.mime===b.photos[i]?.mime&&p.caption===b.photos[i]?.caption&&p.data===b.photos[i]?.data)||existing.photos.length!==b.photos.length)return {status:409,body:{error:"Submission conflict"}};
    return {status:200,body:{id:existing.id,preview:invoicePreview(existing.billableLines)}};
   }
   await recordTimeline(tx as unknown as Db,{tenantId,aggregateType:"job",aggregateId:jobId,eventType:"field_report_confirmed",actorSubject:authorSubject,payload:{reportId:r.id,photoCount:r.photos.length,billableLineCount:r.billableLines.length}});
   return {status:201,body:{id:r.id,preview:invoicePreview(r.billableLines)}};
  });
  return reply.code(result.status).send(result.body);
 });
 app.post<{Params:Params;Body:{approved?:boolean}}>(root+"/jobs/:jobId/reports/:reportId/draft-invoice",async(req,reply)=>{
  if(!requireDispatcher(req.auth))return reply.code(403).send({error:"Dispatcher approval required"});
  if(req.body?.approved!==true||!uuid.test(req.params.reportId))return reply.code(400).send({error:"Explicit approval required"});
  const job=await accessible(req);if(!job)return reply.code(403).send({error:"forbidden"});
  const {tenantId,jobId,reportId}=req.params;
  if(job.legacyHistorical||job.status!=="completed")return reply.code(409).send({error:"Only completed, nonhistorical jobs may create drafts."});
  const lock=tenantId+":"+jobId;if(draftLocks.has(lock))return reply.code(409).send({error:"A draft is already being processed."});
  draftLocks.add(lock);
  try{
   const [report]=await db.select().from(fieldCopilotReports).where(and(eq(fieldCopilotReports.tenantId,tenantId),eq(fieldCopilotReports.jobId,jobId),eq(fieldCopilotReports.id,reportId)));
   if(!report)return reply.code(404).send({error:"Report not found"});
   if(report.invoiceId)return {id:report.invoiceId,status:"already_created"};
   const [billing]=await db.select({id:invoices.id}).from(invoices).where(and(eq(invoices.tenantId,tenantId),eq(invoices.jobId,jobId),ne(invoices.status,"void")));
   if(billing)return reply.code(409).send({error:"Job already has an invoice. Review the existing invoice rather than duplicate billing.",invoiceId:billing.id});
   const preview=invoicePreview(report.billableLines);
   if(!preview.items.length||preview.totalCents<=0)return reply.code(400).send({error:"Report needs explicitly priced billable lines with a positive total."});
   const headers:Record<string,string>={"content-type":"application/json","idempotency-key":"field-report-draft-"+reportId,"x-clerk-user-id":req.auth!.clerkUserId};
   if(typeof req.headers.authorization==="string")headers.authorization=req.headers.authorization;
   const response=await app.inject({method:"POST",url:`/v1/tenants/${tenantId}/invoices/draft`,headers,payload:{jobId,lines:preview.items}});
   const result=response.json() as {id?:string;error?:string;invoiceId?:string};
   if(response.statusCode>=300||!result.id)return reply.code(response.statusCode>=400?response.statusCode:500).send(result);
   await db.update(fieldCopilotReports).set({invoiceId:result.id}).where(and(eq(fieldCopilotReports.tenantId,tenantId),eq(fieldCopilotReports.id,reportId)));
   return reply.code(201).send({id:result.id,status:"draft"});
  }finally{draftLocks.delete(lock);}
 });
}
