import type { FastifyInstance } from "fastify";
import { and, desc, eq, sql } from "drizzle-orm";
import { emailDocuments, customers, tenants, type Db } from "@sinkur/db";
import { recordTimeline } from "../../lib/timeline.js";
import { refreshCustomerSearchVector } from "../../lib/customer-search.js";
import { ImapFlow } from "imapflow";
import { requireDispatcher } from "../../plugins/tenant-auth.js";
import { digestFile,kinds,statuses,maxFile } from "../../lib/email-digest.js";
const root="/v1/tenants/:tenantId/email-workspace";
type Params={tenantId:string;id:string};
const MAX_DOCS=20;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function configured(){return Boolean(process.env.SINKUR_IMAP_HOST&&process.env.SINKUR_IMAP_USER&&process.env.SINKUR_IMAP_PASSWORD);}
export async function registerEmailWorkspace(app:FastifyInstance,db:Db){
 async function insert(tenantId:string,name:string,bytes:Buffer){
   const docs=await digestFile(name,bytes);
   const rows=await db.insert(emailDocuments).values(docs.map(d=>({...d,tenantId}))).onConflictDoNothing({target:[emailDocuments.tenantId,emailDocuments.fingerprint]}).returning({id:emailDocuments.id});
   return {added:rows.length,duplicates:docs.length-rows.length};
 }
 app.get<{Params:Params}>(root,async(req,reply)=>{
   if(!requireDispatcher(req.auth)) return reply.code(403).send({error:"forbidden"});
   const documents=await db.select().from(emailDocuments).where(eq(emailDocuments.tenantId,req.params.tenantId)).orderBy(desc(emailDocuments.createdAt));
   return {documents,imapConfigured:configured()};
 });
 app.post<{Params:Params;Body:{files?:{name:string;data:string}[]}}>(root+"/import",{bodyLimit:32*1024*1024},async(req,reply)=>{
   if(!requireDispatcher(req.auth)) return reply.code(403).send({error:"forbidden"});
   const files=req.body?.files;
   if(!Array.isArray(files)||files.length<1||files.length>MAX_DOCS||files.some(f=>typeof f?.name!=="string"||!f.name.trim()||typeof f.data!=="string"||f.data.length>Math.ceil(maxFile/3)*4||!/^[A-Za-z0-9+/]*={0,2}$/.test(f.data))) return reply.code(400).send({error:"invalid_files",message:"Import 1–20 files, up to 4 MB each and 24 MB per batch."});
   if(files.reduce((sum,f)=>sum+Math.floor(f.data.length*3/4),0)>24*1024*1024)return reply.code(413).send({error:"batch_too_large"});
   let added=0,duplicates=0; const errors:{name:string;message:string}[]=[];
   for(const f of files){try{const result=await insert(req.params.tenantId,f.name,Buffer.from(f.data,"base64"));added+=result.added;duplicates+=result.duplicates;}catch{errors.push({name:f.name,message:"Could not read document."});}}
   return {added,duplicates,errors};
 });
 app.post<{Params:Params;Body:{host?:string;port?:number;user?:string;password?:string;mailbox?:string;before?:string;limit?:number}}>(root+"/sync",async(req,reply)=>{
   if(!requireDispatcher(req.auth)) return reply.code(403).send({error:"forbidden"});
   const manual=req.body?.host!==undefined;
   if(manual&&process.env.SINKUR_FIRST_RUN_WIZARD!=="1")return reply.code(403).send({error:"local_setup_only"});
   const host=manual?req.body.host:process.env.SINKUR_IMAP_HOST;
   const user=manual?req.body.user:process.env.SINKUR_IMAP_USER;
   const pass=manual?req.body.password:process.env.SINKUR_IMAP_PASSWORD;
   const port=manual?Number(req.body.port??993):Number(process.env.SINKUR_IMAP_PORT??993);
   const mailbox=manual?req.body.mailbox??"INBOX":process.env.SINKUR_IMAP_MAILBOX??"INBOX";
   if(!host||!user||!pass||typeof host!=="string"||!/^([a-z0-9-]+\.)+[a-z]{2,63}$/i.test(host)||typeof user!=="string"||typeof pass!=="string"||user.length>320||pass.length>512||port!==993||typeof mailbox!=="string"||mailbox.length>200) return reply.code(409).send({error:"imap_not_configured",message:"Enter a valid IMAP hostname, username and app password. TLS port 993 is required."});
   const requestedLimit=Number(req.body?.limit??50);const before=req.body?.before;
   if(![50,100,250].includes(requestedLimit)||before!==undefined&&(typeof before!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(before)||!Number.isFinite(Date.parse(before))))return reply.code(400).send({error:"invalid_scan_window"});
   const client=new ImapFlow({host,port,secure:true,auth:{user,pass},logger:false,connectionTimeout:15000,socketTimeout:30000});
   let added=0,duplicates=0,skipped=0;
   try{
     await client.connect();
     const lock=await client.getMailboxLock(mailbox,{readOnly:true});
     try{
       const total=client.mailbox ? client.mailbox.exists : 0;
       if(total>0) {
       const uids=before?await client.search({before:new Date(before)},{uid:true}):null;
       const candidates=Array.isArray(uids)?(uids.length?await client.fetchAll(uids.slice(-requestedLimit),{size:true,uid:true},{uid:true}):[]):await client.fetchAll(`${Math.max(1,total-requestedLimit+1)}:${total}`,{size:true,uid:true});
       for(const candidate of candidates){
         if(candidate.size===undefined||candidate.size>maxFile){skipped++;continue;}
         const message=await client.fetchOne(String(candidate.uid),{source:true,uid:true},{uid:true});
         if(!message||!message.source||message.source.length>maxFile){skipped++;continue;}
         try{const r=await insert(req.params.tenantId,`email-${message.uid}.eml`,message.source);added+=r.added;duplicates+=r.duplicates;}catch{skipped++;}
       }}
     }finally{lock.release();}
     return {added,duplicates,skipped};
   }catch{return reply.code(502).send({error:"imap_failed",message:"Could not sync mailbox. Check local IMAP configuration."});}
   finally{try{await client.logout();}catch{client.close();}}
 });
 app.get<{Params:Params}>(root+"/setup",async(req,reply)=>{
   if(!requireDispatcher(req.auth))return reply.code(403).send({error:"forbidden"});
   const [tenant]=await db.select({completedAt:tenants.onboardingCompletedAt}).from(tenants).where(eq(tenants.id,req.params.tenantId));
   return {completed:Boolean(tenant?.completedAt)};
 });
 app.post<{Params:Params}>(root+"/complete-setup",async(req,reply)=>{
   if(!requireDispatcher(req.auth))return reply.code(403).send({error:"forbidden"});
   await db.update(tenants).set({onboardingCompletedAt:new Date()}).where(eq(tenants.id,req.params.tenantId));
   return {completed:true};
 });
 app.post<{Params:Params;Body:{clients?:{documentId:string;name:string;email?:string;phone?:string}[]}}>(root+"/clients",async(req,reply)=>{
   if(!requireDispatcher(req.auth))return reply.code(403).send({error:"forbidden"});
   const list=req.body?.clients;
   const validEmail=(x:string)=>/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x);
   if(!Array.isArray(list)||!list.length||list.length>100)return reply.code(400).send({error:"invalid_clients"});
   for(const c of list)if(!c||typeof c.documentId!=="string"||!uuid.test(c.documentId)||typeof c.name!=="string"||!c.name.trim()||c.name.length>180||c.email!==undefined&&(typeof c.email!=="string"||c.email.length>320||(c.email.trim()&&!validEmail(c.email.trim())))||c.phone!==undefined&&(typeof c.phone!=="string"||c.phone.length>40)||!c.email?.trim()&&!c.phone?.trim())return reply.code(400).send({error:"invalid_clients",message:"Each selected client needs a name and email or phone."});
   const tenantId=req.params.tenantId;
   const normPhone=(p:string)=>p.replace(/\D/g,"").replace(/^1(?=\d{10}$)/,"");
   return db.transaction(async tx=>{
     await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${tenantId}))`);
     const existing=await tx.select().from(customers).where(eq(customers.tenantId,tenantId));
     let created=0,linked=0;const errors:{documentId:string;message:string}[]=[];const linkedTo:{documentId:string;customerId:string}[]=[];
     for(const c of list){
       const [doc]=await tx.select().from(emailDocuments).where(and(eq(emailDocuments.id,c.documentId),eq(emailDocuments.tenantId,tenantId)));
       if(!doc){errors.push({documentId:c.documentId,message:"Source document not found"});continue;}
       if(doc.customerId){linked++;linkedTo.push({documentId:doc.id,customerId:doc.customerId});continue;}
       const email=c.email?.trim().toLowerCase()||null,phone=c.phone?.trim()||null,name=c.name.trim();
       const matches=existing.filter(x=>Boolean(email&&x.email?.toLowerCase()===email)||Boolean(phone&&normPhone(phone)&&x.phones?.some(p=>normPhone(p)===normPhone(phone))));
       if(matches.length>1||matches.length===1&&matches[0]!.name.trim().toLowerCase()!==name.toLowerCase()){errors.push({documentId:c.documentId,message:"Existing client has matching contact details but a different name. Review the directory before importing."});continue;}
       let customer=matches[0];
       if(!customer){
         const [newClient]=await tx.insert(customers).values({tenantId,name,email,phones:phone?[phone]:[]}).returning();
         customer=newClient!;existing.push(customer);created++;
         await recordTimeline(tx as unknown as Db,{tenantId,aggregateType:"customer",aggregateId:customer.id,eventType:"customer_created",actorSubject:req.auth!.clerkUserId,payload:{name:customer.name,source:"email_import",documentId:doc.id}});
         await refreshCustomerSearchVector(tx as unknown as Db,customer.id,customer.name,customer.email);
       }else linked++;
       await tx.update(emailDocuments).set({customerId:customer.id,clientName:name,clientEmail:email,clientPhone:phone}).where(and(eq(emailDocuments.tenantId,tenantId),eq(emailDocuments.id,doc.id)));linkedTo.push({documentId:doc.id,customerId:customer.id});
     }
     return {created,linked,errors,customers:linkedTo};
   });
 });
 app.patch<{Params:Params;Body:Record<string,unknown>}>(root+"/documents/:id",async(req,reply)=>{
   if(!requireDispatcher(req.auth)) return reply.code(403).send({error:"forbidden"});
   if(!uuid.test(req.params.id)) return reply.code(400).send({error:"invalid_id"});
   const b=req.body??{};
   const str=(x:unknown,max:number)=>x===null||x===""?null:typeof x==="string"&&x.trim().length<=max?x.trim():undefined;
   const kind=b.kind as typeof kinds[number], ref=str(b.orderRef,80), vendor=str(b.vendor,180), currency=str(b.currency,3), progress=b.progress as typeof statuses[number]|null;
   const amount=b.amountCents;
   if(!kinds.includes(kind)||kind==="invoice"||kind==="unknown"||ref===undefined||vendor===undefined||currency===undefined||!(progress===null||statuses.includes(progress))||!(amount===null||(typeof amount==="number"&&Number.isInteger(amount)&&amount>=0&&amount<=2147483647))||currency!==null&&!/^[A-Z]{3}$/.test(currency)||kind==="receipt"&&(amount===null||!currency)||kind!=="receipt"&&!ref)
     return reply.code(400).send({error:"invalid_review",message:"Provide a valid reference for work orders/updates and amount + currency for receipts."});
   const rows=await db.update(emailDocuments).set({kind,orderRef:ref?.toUpperCase().replace(/\s+/g,"-")??null,vendor,amountCents:kind==="receipt"?amount as number:null,currency:kind==="receipt"?currency:null,progress:kind==="receipt"?null:progress,reviewedAt:new Date(),reviewedBy:req.auth!.clerkUserId}).where(and(eq(emailDocuments.tenantId,req.params.tenantId),eq(emailDocuments.id,req.params.id))).returning();
   if(!rows.length)return reply.code(404).send({error:"not_found"});
   return rows[0];
 });
}
