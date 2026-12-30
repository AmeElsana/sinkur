import type { FastifyInstance } from "fastify";
import { and,eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { customers,properties,jobs,jobAssignments,staffMemberships,membershipRevocations,dispatchTechnicianProfiles,dispatchJobRequirements,type Db } from "@sinkur/db";
import { requireDispatcher, requireAdmin } from "../../plugins/tenant-auth.js";
import { rankDispatch } from "../../lib/dispatch-ranking.js";
import { nextJobStatus,type JobStatus } from "@sinkur/domain";

const prefix="/v1/tenants/:tenantId/dispatch-assistant";
type Params={tenantId:string};
type Body=Record<string,unknown>;
const uuid=(x:unknown):x is string=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const stringList=(x:unknown):string[]|null=>Array.isArray(x)&&x.length<=50&&x.every(y=>typeof y==="string"&&y.trim().length>0&&y.length<=80)?[...new Set(x.map(y=>(y as string).trim()))]:null;
const duration=(v:unknown):v is number=>typeof v==="number"&&Number.isInteger(v)&&v>=15&&v<=1440;
export async function registerDispatchAssistant(app:FastifyInstance,db:Db){
 async function snapshot(tenantId:string){
  const [techs,revokes,profiles,requirements,allJobs,allCustomers,allProperties,assignments]=await Promise.all([
    db.select({id:staffMemberships.clerkUserId}).from(staffMemberships).where(and(eq(staffMemberships.tenantId,tenantId),eq(staffMemberships.role,"technician"))),
    db.select({id:membershipRevocations.subject}).from(membershipRevocations).where(eq(membershipRevocations.tenantId,tenantId)),
    db.select().from(dispatchTechnicianProfiles).where(eq(dispatchTechnicianProfiles.tenantId,tenantId)),
    db.select().from(dispatchJobRequirements).where(eq(dispatchJobRequirements.tenantId,tenantId)),
    db.select().from(jobs).where(eq(jobs.tenantId,tenantId)),
    db.select({id:customers.id,name:customers.name}).from(customers).where(eq(customers.tenantId,tenantId)),
    db.select().from(properties).where(eq(properties.tenantId,tenantId)),
    db.select().from(jobAssignments).where(and(eq(jobAssignments.tenantId,tenantId),eq(jobAssignments.active,true)))
  ]);
  const technicians=techs.map(t=>t.id).filter(id=>!revokes.some(r=>r.id===id));
  const reqMap=new Map(requirements.map(r=>[r.jobId,r]));
  const jobMap=new Map(allJobs.map(j=>[j.id,j]));
  const customerMap=new Map(allCustomers.map(c=>[c.id,c.name]));
  const propertyMap=new Map(allProperties.map(p=>[p.id,{city:p.city,postal:p.postal,state:p.state,line1:p.line1,customerId:p.customerId}]));
  return {technicians,profiles:profiles.filter(p=>technicians.includes(p.technicianClerkUserId)),requirements,
   jobs:allJobs.filter(j=>!j.legacyHistorical&&nextJobStatus(j.status as JobStatus,"schedule")).map(j=>({id:j.id,status:j.status,customerName:customerMap.get(j.customerId)??"Unknown customer",reference:j.legacyWorkOrderRef,description:j.legacyDescription,property:j.propertyId&&propertyMap.get(j.propertyId)?.customerId===j.customerId?propertyMap.get(j.propertyId)!:null,requirement:reqMap.get(j.id)??null})),
   assignments:assignments.flatMap(a=>jobMap.has(a.jobId)?[{jobId:a.jobId,technicianClerkUserId:a.technicianClerkUserId,scheduledAt:a.scheduledAt,durationMinutes:reqMap.get(a.jobId)?.durationMinutes??null,status:jobMap.get(a.jobId)!.status}]:[])
  };
 }
 app.get<{Params:Params}>(prefix,async(req,reply)=>{
  if(!requireDispatcher(req.auth))return reply.code(403).send({error:"forbidden"});
  const data=await snapshot(req.params.tenantId);return {technicians:data.technicians,profiles:data.profiles,jobs:data.jobs,canCreateLocalTech:requireAdmin(req.auth)&&process.env.SINKUR_FIRST_RUN_WIZARD==="1"};
 });
 // Local, single-user workspaces may keep a real dispatch roster without creating external login accounts.
 app.post<{Params:Params;Body:Body}>(prefix+"/technicians",async(req,reply)=>{
  if(!requireAdmin(req.auth)||process.env.SINKUR_FIRST_RUN_WIZARD!=="1")return reply.code(403).send({error:"local_admin_only"});
  const {tenantId}=req.params,b=req.body;
  if(b?.confirmed!==true||typeof b.displayName!=="string"||!b.displayName.trim()||b.displayName.length>180)return reply.code(400).send({error:"explicit_name_and_confirmation_required"});
  const technicianClerkUserId="local-tech-"+randomUUID(),displayName=b.displayName.trim();
  const profile=await db.transaction(async tx=>{
   await tx.insert(staffMemberships).values({tenantId,clerkUserId:technicianClerkUserId,role:"technician"});
   return (await tx.insert(dispatchTechnicianProfiles).values({tenantId,technicianClerkUserId,displayName,skills:[],serviceCities:[],servicePostals:[],dispatchable:true}).returning())[0];
  });
  return reply.code(201).send(profile);
 });
 app.post<{Params:Params;Body:Body}>(prefix+"/profile",async(req,reply)=>{
  if(!requireDispatcher(req.auth))return reply.code(403).send({error:"forbidden"});
  const {tenantId}=req.params,b=req.body;
  const skills=stringList(b?.skills),serviceCities=stringList(b?.serviceCities),servicePostals=stringList(b?.servicePostals);
  if(typeof b?.technicianClerkUserId!=="string"||typeof b.displayName!=="string"||!b.displayName.trim()||b.displayName.length>180||!skills||!serviceCities||!servicePostals||typeof b.dispatchable!=="boolean")return reply.code(400).send({error:"invalid_profile"});
  const data=await snapshot(tenantId);
  if(!data.technicians.includes(b.technicianClerkUserId))return reply.code(404).send({error:"technician_not_found"});
  const fields={displayName:b.displayName.trim(),skills,serviceCities,servicePostals,dispatchable:b.dispatchable,updatedAt:new Date()};
  const [profile]=await db.insert(dispatchTechnicianProfiles).values({tenantId,technicianClerkUserId:b.technicianClerkUserId,...fields}).onConflictDoUpdate({target:[dispatchTechnicianProfiles.tenantId,dispatchTechnicianProfiles.technicianClerkUserId],set:fields}).returning();
  return profile;
 });
 app.post<{Params:Params;Body:Body}>(prefix+"/requirements",async(req,reply)=>{
  if(!requireDispatcher(req.auth))return reply.code(403).send({error:"forbidden"});
  const b=req.body,{tenantId}=req.params,requiredSkills=stringList(b?.requiredSkills);
  if(!uuid(b?.jobId)||!requiredSkills||typeof b.urgency!=="string"||!["normal","priority","urgent"].includes(b.urgency)||(b.durationMinutes!==null&&!duration(b.durationMinutes)))return reply.code(400).send({error:"invalid_requirements"});
  const [job]=await db.select({id:jobs.id}).from(jobs).where(and(eq(jobs.tenantId,tenantId),eq(jobs.id,b.jobId)));
  if(!job)return reply.code(404).send({error:"job_not_found"});
  const fields={requiredSkills,urgency:b.urgency,durationMinutes:b.durationMinutes as number|null,updatedAt:new Date()};
  return (await db.insert(dispatchJobRequirements).values({tenantId,jobId:b.jobId,...fields}).onConflictDoUpdate({target:[dispatchJobRequirements.tenantId,dispatchJobRequirements.jobId],set:fields}).returning())[0];
 });
 async function recommendation(tenantId:string,b:Body){
  if(!uuid(b?.jobId)||typeof b.scheduledAt!=="string"||!Number.isFinite(Date.parse(b.scheduledAt)))return {error:"invalid_request",status:400} as const;
  const start=new Date(b.scheduledAt);
  if(start.getTime()<Date.now()-1000*60)return {error:"visit_in_past",status:400} as const;
  const data=await snapshot(tenantId),job=data.jobs.find(j=>j.id===b.jobId);
  if(!job)return {error:"job_unavailable",status:409} as const;
  if(!job.requirement?.durationMinutes)return {error:"duration_required",status:409} as const;
  const durationMinutes=job.requirement.durationMinutes;
  return {status:200,job,ranked:rankDispatch({jobId:job.id,start,durationMinutes,requirement:job.requirement,city:job.property?.city??null,postal:job.property?.postal??null,technicians:data.technicians,profiles:data.profiles,assignments:data.assignments}),scheduledAt:start.toISOString(),durationMinutes} as const;
 }
 app.post<{Params:Params;Body:Body}>(prefix+"/recommend",async(req,reply)=>{
  if(!requireDispatcher(req.auth))return reply.code(403).send({error:"forbidden"});
  const result=await recommendation(req.params.tenantId,req.body);
  return reply.code(result.status).send(result);
 });
 // Serialize assistant confirmations within this API process. Native schedule route owns the lifecycle transition and timeline.
 const confirming=new Set<string>();
 app.post<{Params:Params;Body:Body}>(prefix+"/confirm",async(req,reply)=>{
  if(!requireDispatcher(req.auth))return reply.code(403).send({error:"forbidden"});
  const {tenantId}=req.params,b=req.body;
  if(b?.confirmed!==true||typeof b.technicianClerkUserId!=="string")return reply.code(400).send({error:"confirmation_required"});
  if(confirming.has(tenantId))return reply.code(409).send({error:"dispatch_in_progress"});
  confirming.add(tenantId);
  try{
   const result=await recommendation(tenantId,b);
   if(result.status!==200)return reply.code(result.status).send(result);
   const selected=result.ranked.find(r=>r.technicianClerkUserId===b.technicianClerkUserId);
   if(!selected?.eligible)return reply.code(409).send({error:"technician_unavailable"});
   if(selected.unknown.length&&b.acknowledgedUnknown!==true)return reply.code(409).send({error:"unknowns_require_review",unknown:selected.unknown});
   const response=await app.inject({method:"POST",url:`/v1/tenants/${tenantId}/jobs/${result.job.id}/schedule`,
    headers:{"content-type":"application/json","idempotency-key":randomUUID(),...(typeof req.headers.authorization==="string"?{authorization:req.headers.authorization}:{"x-clerk-user-id":req.auth!.clerkUserId})},
    payload:{technicianClerkUserId:selected.technicianClerkUserId,scheduledAt:result.scheduledAt}});
   return reply.code(response.statusCode).send(response.json());
  }finally{confirming.delete(tenantId);}
 });
}
