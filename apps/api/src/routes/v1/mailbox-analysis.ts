import type { FastifyInstance } from "fastify";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { mailboxMessages,mailboxScanRuns,emailDocuments,customers,jobs,type Db } from "@sinkur/db";
import { ImapFlow } from "imapflow";
import { requireAdmin } from "../../plugins/tenant-auth.js";
import { analyzeMailbox,mailboxMaxFile,normalizeAddress,parseMailboxMessage,validMailbox } from "../../lib/mailbox-analysis.js";
import { scanAllFolders } from "../../lib/mailbox-scan.js";
import { digestFile } from "../../lib/email-digest.js";
import { recordTimeline } from "../../lib/timeline.js";
import { refreshCustomerSearchVector } from "../../lib/customer-search.js";
type Params={tenantId:string;id?:string};
const root="/v1/tenants/:tenantId/mailbox-analysis";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const active=new Map<string,{tenantId:string;account:string;cancel:boolean;client?:ImapFlow}>();
export async function registerMailboxAnalysis(app:FastifyInstance,db:Db){
 const readMessages=(tenantId:string,account:string)=>db.select().from(mailboxMessages).where(and(eq(mailboxMessages.tenantId,tenantId),eq(mailboxMessages.mailboxAddress,account)));
 async function ingest(tenantId:string,account:string,folder:string,bytes:Buffer){
  const parsed=await parseMailboxMessage(account,folder,bytes);
  const rows=await db.insert(mailboxMessages).values({...parsed,tenantId}).onConflictDoNothing({target:[mailboxMessages.tenantId,mailboxMessages.mailboxAddress,mailboxMessages.mailKey]}).returning({id:mailboxMessages.id});
  // Preserve explicit invoice/receipt/work order attachments as staged documents; conversational work detection is independent.
  if(rows.length&&(/\b(?:invoice|receipt|work order)\b/i.test(parsed.subject)||parsed.attachmentNames.some(a=>/\.(?:pdf|txt|csv)$/i.test(a)))){
    try{
      const docs=(await digestFile("mailbox-message.eml",bytes)).filter(d=>d.kind==="invoice"||d.kind==="receipt"||d.kind==="work_order"&&d.orderRef);
      if(docs.length)await db.insert(emailDocuments).values(docs.map(d=>({...d,tenantId}))).onConflictDoNothing({target:[emailDocuments.tenantId,emailDocuments.fingerprint]});
    }catch{return {added:rows.length,documentsWarning:true};}
  }
  return {added:rows.length,documentsWarning:false};
 }
 app.get<{Params:Params;Querystring:{account?:string}}>(root,async(req,reply)=>{
  if(!requireAdmin(req.auth))return reply.code(403).send({error:"admin_required"});
  const tenantId=req.params.tenantId;
  const [registered,scans,directory]=await Promise.all([
   db.selectDistinct({account:mailboxMessages.mailboxAddress}).from(mailboxMessages).where(eq(mailboxMessages.tenantId,tenantId)),
   db.select().from(mailboxScanRuns).where(eq(mailboxScanRuns.tenantId,tenantId)).orderBy(desc(mailboxScanRuns.createdAt)).limit(20),
   db.select({id:customers.id,name:customers.name,email:customers.email}).from(customers).where(eq(customers.tenantId,tenantId)).orderBy(customers.name),
  ]);
  // An interrupted process has no in-memory control; a new run is safe because imports are idempotent.
  for(const scan of scans)if(scan.status==="running"&&!active.has(scan.id)){scan.status="interrupted";await db.update(mailboxScanRuns).set({status:"interrupted",updatedAt:new Date()}).where(and(eq(mailboxScanRuns.tenantId,tenantId),eq(mailboxScanRuns.id,scan.id)));}
  const accounts=[...new Set([...registered.map(r=>r.account),...scans.map(r=>r.mailboxAddress)])];
  const account=req.query.account?normalizeAddress(req.query.account):accounts[0]??null;
  const messages=account?await readMessages(tenantId,account):[];
  const candidates=analyzeMailbox(messages);
  return {accounts,account,scans,directory,messageCount:messages.length,candidates:candidates.map(({messageIds,...rest})=>rest)};
 });
 app.get<{Params:Params;Querystring:{account?:string}}>(root+"/status",async(req,reply)=>{
  if(!requireAdmin(req.auth))return reply.code(403).send({error:"admin_required"});
  const account=req.query.account?normalizeAddress(req.query.account):null,tenantId=req.params.tenantId;
  const scans=await db.select().from(mailboxScanRuns).where(and(eq(mailboxScanRuns.tenantId,tenantId),account?eq(mailboxScanRuns.mailboxAddress,account):undefined)).orderBy(desc(mailboxScanRuns.createdAt)).limit(10);
  for(const scan of scans)if(scan.status==="running"&&!active.has(scan.id)){scan.status="interrupted";await db.update(mailboxScanRuns).set({status:"interrupted",updatedAt:new Date()}).where(and(eq(mailboxScanRuns.tenantId,tenantId),eq(mailboxScanRuns.id,scan.id)));}
  return {scans};
 });
 app.post<{Params:Params;Body:{account:string;files:{name:string;data:string}[]}}>(root+"/import",{bodyLimit:32*1024*1024},async(req,reply)=>{
  if(!requireAdmin(req.auth))return reply.code(403).send({error:"admin_required"});
  const b=req.body;
  if(!b||!validMailbox(b.account)||!Array.isArray(b.files)||!b.files.length||b.files.length>20||b.files.some(f=>typeof f?.data!=="string"||f.data.length>Math.ceil(mailboxMaxFile/3)*4||!/^[A-Za-z0-9+/]*={0,2}$/.test(f.data))||b.files.reduce((n,f)=>n+f.data.length,0)>30*1024*1024)return reply.code(400).send({error:"invalid_import",message:"Provide a company email address and up to 20 messages under 4 MB each."});
  let added=0,duplicates=0,skipped=0,documentWarnings=0;
  for(const f of b.files)try{const r=await ingest(req.params.tenantId,normalizeAddress(b.account),"Archive export",Buffer.from(f.data,"base64"));added+=r.added;duplicates+=1-r.added;documentWarnings+=Number(r.documentsWarning);}catch{skipped++;}
  return {added,duplicates,skipped,documentWarnings};
 });
 app.post<{Params:Params;Body:{account:string;host:string;user:string;password:string}}>(root+"/scan",async(req,reply)=>{
  if(!requireAdmin(req.auth)||process.env.SINKUR_FIRST_RUN_WIZARD!=="1")return reply.code(403).send({error:"local_admin_required"});
  const {account,host,user,password}=req.body??{};
  if(!validMailbox(account)||typeof host!=="string"||!/^([a-z0-9-]+\.)+[a-z]{2,63}$/i.test(host)||typeof user!=="string"||!user||user.length>320||typeof password!=="string"||!password||password.length>512)return reply.code(400).send({error:"invalid_connection",message:"Enter your company mailbox, TLS IMAP server, username and app password."});
  const tenantId=req.params.tenantId,mailboxAddress=normalizeAddress(account);
  if([...active.values()].some(a=>a.tenantId===tenantId&&a.account===mailboxAddress))return reply.code(409).send({error:"scan_running"});
  const [run]=await db.insert(mailboxScanRuns).values({tenantId,mailboxAddress,status:"running"}).returning();
  const id=run!.id,control={tenantId,account:mailboxAddress,cancel:false,client:undefined as ImapFlow|undefined};active.set(id,control);
  const update=async(p:Partial<typeof mailboxScanRuns.$inferInsert>)=>db.update(mailboxScanRuns).set({...p,updatedAt:new Date()}).where(and(eq(mailboxScanRuns.tenantId,tenantId),eq(mailboxScanRuns.id,id)));
  // Password is captured only by the in-memory task, never stored or logged.
  void (async()=>{
   let scanned=0,added=0,duplicates=0,skipped=0,foldersDone=0;const errors:string[]=[];
   const warning=(message:string)=>{if(errors.length<30)errors.push(message);};
   const client=new ImapFlow({host,port:993,secure:true,auth:{user,pass:password},logger:false,connectionTimeout:20000,socketTimeout:60000});control.client=client;
   try{
    await client.connect();
    const result=await scanAllFolders(client,()=>control.cancel,(folder,bytes)=>ingest(tenantId,mailboxAddress,folder,bytes),async state=>{
      scanned=state.scanned;added=state.added;duplicates=state.duplicates;skipped=state.skipped;foldersDone=state.foldersDone;errors.splice(0,errors.length,...state.errors);
      await update(state);
    });
    await update({...result,status:control.cancel?"canceled":result.errors.length||result.skipped?"partial":"complete"});
   }catch{warning("Mailbox connection or scan could not finish. Check IMAP access and retry.");await update({status:control.cancel?"canceled":"failed",currentFolder:null,scanned,added,duplicates,skipped,foldersDone,errors}).catch(()=>{});}
   finally{try{if(control.cancel)client.close();else await client.logout();}catch{client.close();}active.delete(id);}
  })().catch(async()=>{active.delete(id);await update({status:"failed",errors:["Scan stopped unexpectedly. Retry to resume by deduplication."]}).catch(()=>{});});
  return reply.code(202).send({id,status:"running"});
 });
 app.post<{Params:Params}>(root+"/scans/:id/cancel",async(req,reply)=>{
  if(!requireAdmin(req.auth))return reply.code(403).send({error:"admin_required"});
  const control=active.get(req.params.id??"");
  if(!control||control.tenantId!==req.params.tenantId)return reply.code(404).send({error:"scan_not_running"});
  control.cancel=true;control.client?.close();return {status:"canceling"};
 });
 type Publication={account:string;key:string;customerId?:string;customerName?:string;customerEmail?:string;status:"unscheduled"|"completed"|"canceled";description:string;serviceDate?:string|null};
 app.post<{Params:Params;Body:Publication}>(root+"/publish",async(req,reply)=>{
  if(!requireAdmin(req.auth))return reply.code(403).send({error:"admin_required"});
  const b=req.body;
  if(!b||!validMailbox(b.account)||typeof b.key!=="string"||!(/^[0-9a-f]{64}$/.test(b.key))||!["unscheduled","completed","canceled"].includes(b.status)||typeof b.description!=="string"||!b.description.trim()||b.description.length>500)return reply.code(400).send({error:"invalid_confirmation"});
  const when=b.serviceDate?new Date(b.serviceDate):null;
  if(when&&(!/^\d{4}-\d{2}-\d{2}$/.test(b.serviceDate!)||!Number.isFinite(when.getTime())||when.toISOString().slice(0,10)!==b.serviceDate||b.status!=="unscheduled"&&when.getTime()>Date.now()))return reply.code(400).send({error:"invalid_service_date"});
  const tenantId=req.params.tenantId,account=normalizeAddress(b.account),actorSubject=req.auth!.clerkUserId;
  const result=await db.transaction(async tx=>{
   await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${tenantId}))`);
   const messages=await tx.select().from(mailboxMessages).where(and(eq(mailboxMessages.tenantId,tenantId),eq(mailboxMessages.mailboxAddress,account)));
   const c=analyzeMailbox(messages).find(x=>x.key===b.key);
   if(!c)return {code:404,body:{error:"candidate_changed",message:"Refresh the analysis before publishing."}};
   if(c.publishedJobId)return {code:200,body:{id:c.publishedJobId,created:false}};
   if(c.publishedConflict||c.warnings.some(w=>w.startsWith("Multiple work-order")))return {code:409,body:{error:"ambiguous_history",message:"Multiple jobs are represented in this conversation; keep it for manual review."}};
   let customerId=b.customerId;
   if(customerId){if(!uuid.test(customerId)||!(await tx.select({id:customers.id}).from(customers).where(and(eq(customers.tenantId,tenantId),eq(customers.id,customerId))).limit(1)).length)return {code:404,body:{error:"customer_not_found"}};}
   else{
    const name=b.customerName?.trim(),email=b.customerEmail?normalizeAddress(b.customerEmail):"";
    if(!name||name.length>180||!validMailbox(email))return {code:400,body:{error:"confirm_customer",message:"Choose an existing customer or verify a new customer name and email."}};
    const matching=await tx.select().from(customers).where(and(eq(customers.tenantId,tenantId),sql`lower(${customers.email})=${email}`));
    if(matching.length>1||matching[0]&&matching[0].name.toLowerCase()!==name.toLowerCase())return {code:409,body:{error:"customer_conflict",message:"Matching email has a different name; choose the existing verified customer."}};
    if(matching[0])customerId=matching[0].id;
    else{
     const [newCustomer]=await tx.insert(customers).values({tenantId,name,email,phones:[]}).returning();customerId=newCustomer!.id;
     await recordTimeline(tx as unknown as Db,{tenantId,aggregateType:"customer",aggregateId:customerId,eventType:"customer_created",actorSubject,payload:{name,source:"mailbox_analysis",candidateKey:c.key}});
     await refreshCustomerSearchVector(tx as unknown as Db,customerId,name,email);
    }
   }
   const ref=c.orderRef??c.localRef;
   const [existing]=await tx.select().from(jobs).where(and(eq(jobs.tenantId,tenantId),eq(jobs.customerId,customerId!),eq(jobs.legacyWorkOrderRef,ref)));
   if(existing&&existing.status!==b.status)return {code:409,body:{error:"job_conflict",message:"Matching work order already exists with different status; review its native job."}};
   const job=existing??(await tx.insert(jobs).values({tenantId,customerId:customerId!,type:"service_call",status:b.status,legacyWorkOrderRef:ref,legacyServiceDate:when,legacyDescription:b.description.trim(),legacyHistorical:b.status!=="unscheduled",createdAt:when??new Date()}).returning())[0]!;
   for(let i=0;i<c.messageIds.length;i+=500)await tx.update(mailboxMessages).set({publishedJobId:job.id}).where(and(eq(mailboxMessages.tenantId,tenantId),eq(mailboxMessages.mailboxAddress,account),inArray(mailboxMessages.id,c.messageIds.slice(i,i+500))));
   if(!existing){
    const payload={source:"mailbox_analysis",candidateKey:c.key,reference:ref,inferredStatus:c.status,confirmedStatus:b.status,messageCount:c.messageCount,evidence:c.evidence.slice(-5).map(e=>({id:e.messageId,status:e.status,at:e.at})),jobId:job.id};
    await recordTimeline(tx as unknown as Db,{tenantId,aggregateType:"job",aggregateId:job.id,eventType:"mailbox_job_imported",actorSubject,payload});
    await recordTimeline(tx as unknown as Db,{tenantId,aggregateType:"customer",aggregateId:customerId!,eventType:"mailbox_job_imported",actorSubject,payload});
   }
   return {code:existing?200:201,body:{id:job.id,created:!existing}};
  });
  return reply.code(result.code).send(result.body);
 });
}
