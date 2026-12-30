import { createHash } from "node:crypto";
import { simpleParser,type AddressObject } from "mailparser";

export const mailboxMaxFile=4*1024*1024;
export type Contact={email:string;name:string};
export type MailRecord={
 id:string;mailKey:string;mailboxAddress:string;messageId:string|null;threadRefs:string[];
 subject:string;senderEmail:string|null;senderName:string|null;recipients:Contact[];sentAt:Date|null;
 body:string;sourceFolder:string;attachmentNames:string[];publishedJobId:string|null;
};
export type WorkStatus="requested"|"scheduled"|"in_progress"|"blocked"|"completed"|"canceled"|"needs_review";
export type Evidence={messageId:string;subject:string;sender:string|null;at:string|null;folder:string;status:WorkStatus;excerpt:string};
export type WorkCandidate={key:string;localRef:string;orderRef:string|null;title:string;customer:Contact|null;status:WorkStatus;confidence:"strong"|"likely"|"review";firstAt:string|null;lastAt:string|null;messageCount:number;messageIds:string[];evidence:Evidence[];warnings:string[];publishedJobId:string|null;publishedConflict:boolean;};
const hash=(s:string|Buffer)=>createHash("sha256").update(s).digest("hex");
export function normalizeAddress(x:string){return x.trim().toLowerCase();}
export function validMailbox(x:string){return typeof x==="string"&&x.length<=320&&/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x);}
function mid(x:string|undefined|null){return x?.trim().replace(/^<|>$/g,"").toLowerCase().slice(0,998)||null;}
function contacts(value:AddressObject|AddressObject[]|undefined){return (Array.isArray(value)?value:value?[value]:[]).flatMap(v=>v.value).filter(v=>v.address&&validMailbox(v.address)).map(v=>({email:normalizeAddress(v.address!),name:(v.name||"").slice(0,180)}));}
export function freshText(body:string){
 const lines=body.replace(/\r\n/g,"\n").split("\n");
 const result:string[]=[];
 for(const line of lines){
  if(/^\s*(?:On .{0,300}wrote:|[-_ ]{2,}(?:Original Message|Forwarded message)|From:\s*.+@.+)$/i.test(line))break;
  if(/^\s*>/.test(line))continue;
  result.push(line);
 }
 return result.join("\n").trim().slice(0,16000);
}
export async function parseMailboxMessage(mailboxAddress:string,folder:string,bytes:Buffer){
 if(bytes.length>mailboxMaxFile)throw new Error("message too large");
 const mail=await simpleParser(bytes,{skipImageLinks:true,skipHtmlToText:false});
 const messageId=mid(mail.messageId);
 const refs=[...(Array.isArray(mail.references)?mail.references:mail.references?[mail.references]:[]),...(mail.inReplyTo?[mail.inReplyTo]:[])].map(mid).filter((x):x is string=>Boolean(x));
 const from=contacts(mail.from)[0];
 return {mailboxAddress:normalizeAddress(mailboxAddress),mailKey:messageId?"id:"+messageId:"sha:"+hash(bytes),messageId,threadRefs:[...new Set(refs)].slice(-100),
  subject:(mail.subject??"(no subject)").slice(0,500),senderEmail:from?.email??null,senderName:from?.name??null,recipients:[...contacts(mail.to),...contacts(mail.cc)].slice(0,150),
  sentAt:mail.date&&Number.isFinite(mail.date.getTime())?mail.date:null,body:freshText(mail.text??""),sourceFolder:folder.slice(0,300),attachmentNames:mail.attachments.map(a=>a.filename??"attachment").slice(0,50).map(n=>n.slice(0,180))};
}
const normalizeSubject=(s:string)=>s.replace(/^\s*(?:(?:re|fw|fwd)\s*:\s*)+/i,"").replace(/\s+/g," ").trim().toLowerCase();
const generic=new Set(["","(no subject)","service request","work order","job update","update","quote","invoice","receipt","repair","request","hello","hi","follow up","urgent","maintenance request","new job"]);
const freeMailbox=new Set(["gmail.com","outlook.com","hotmail.com","live.com","yahoo.com","icloud.com","aol.com","proton.me","protonmail.com"]);
function internal(email:string,account:string){const domain=account.split("@")[1];return email===account||Boolean(domain&&!freeMailbox.has(domain)&&email.endsWith("@"+domain));}
function outsiders(m:MailRecord){
 const sender=m.senderEmail&&!internal(m.senderEmail,m.mailboxAddress)?[{email:m.senderEmail,name:m.senderName??""}]:[];
 return [...sender,...m.recipients.filter(r=>!internal(r.email,m.mailboxAddress))];
}
function refs(m:MailRecord){
 return [...new Set([...((m.subject+"\n"+m.body).matchAll(/\b(?:work\s*order|w\.?o\.?|job|project)\s*(?:(?:number|no\.?|id)\s*)?[:#]\s*([A-Z0-9][A-Z0-9-]{1,79})\b/gi))].map(x=>x[1]!.toUpperCase()).concat([...m.subject.matchAll(/\b(WO[- ]\d{2,})\b/gi)].map(x=>x[1]!.toUpperCase().replace(/\s+/g,"-"))))];
}
const service=/\b(?:repair|fix|replace|install|installation|inspect|inspection|maintenance|service\s+(?:call|visit|request)|plumb(?:er|ing)?|electric(?:al|ian)?|hvac|heating|cooling|air condition(?:er|ing)|furnace|leak(?:ing)?|clog(?:ged)?|drain|water heater|roof|flooring|paint(?:ing)?|outlet|wiring|breaker|pipe|valve|pump|compressor|unit|boiler|sprinkler|landscap(?:e|ing)|cleaning|door|window|contractor|technician|site visit|work order|job site)\b/i;
const intent=/\b(?:need|request|please|could you|can you|would you|looking for|schedule|book|send (?:a|the) (?:tech|technician|plumber)|come (?:out|by)|estimate|quote|not working|stopped working|broken|no heat|no hot water)\b/i;
const irrelevant=/\b(?:unsubscribe|webinar|newsletter|marketing campaign|job application|career opportunity|job opening|resume|résumé|employee benefits|payroll|sales pitch|promotional offer)\b/i;
function serviceIntent(m:MailRecord){const text=m.subject+"\n"+m.body;return refs(m).length>0||service.test(text)&&!irrelevant.test(text)&&(intent.test(text)||statusRules.some(r=>r.status!=="requested"&&r.pattern.test(text)));}
const statusRules:{status:WorkStatus;pattern:RegExp}[]=[
 {status:"canceled",pattern:/\b(?:work\s*order|job|service call|visit|appointment|request)\s+(?:was\s+|is\s+|has been\s+)?cancel(?:l)?ed\b|\b(?:please\s+cancel (?:the|our)|no longer need (?:the|a|your) (?:repair|service|visit)|cancel (?:the|our) (?:job|visit|appointment))\b/i},
 {status:"blocked",pattern:/\b(?:waiting (?:on|for) (?:parts|materials|approval|access|payment to proceed)|on hold|blocked|unable to (?:complete|finish|access)|cannot (?:complete|finish)|out of stock|backordered|back-ordered)\b/i},
 {status:"in_progress",pattern:/\b(?:still (?:leaking|broken|not working|not resolved|having (?:the )?(?:same )?issue)|(?:issue|problem|fault) (?:has )?(?:returned|recurred|persists|persisted)|not (?:yet )?(?:fixed|completed|finished|resolved)|need(?:s)? (?:a )?(?:return|another|follow-up) visit|reopen(?:ed)?|in progress|work (?:has )?(?:started|begun)|we(?:'re| are) (?:working on|on site)|technician (?:is |has arrived )?on site|started (?:the )?(?:repair|installation|work))\b/i},
 {status:"completed",pattern:/\b(?:(?:work\s*order|job|repair|installation|service|work|inspection|project)\s+(?:was\s+|is\s+|has been\s+|now\s+)?(?:complete(?:d)?|finished|done)|(?:we|i|our (?:tech|technician|team))\s+(?:have\s+|has\s+)?(?:completed|finished|fixed|resolved|repaired|replaced|installed)\b(?: [^.!?\n]{0,100})?|(?:the )?(?:leak|issue|problem|fault)\s+(?:is\s+|was\s+|has been\s+)?(?:fixed|resolved|repaired)|(?:everything|system|unit|equipment|air conditioner|furnace)\s+(?:is\s+)?(?:working again|back up and running|fully operational))\b/i},
 {status:"scheduled",pattern:/\b(?:(?:visit|job|appointment|service call)\s+(?:is\s+|has been\s+|was\s+)?(?:scheduled|booked|confirmed)|(?:we|our (?:tech|technician|team))\s+(?:will|can)\s+(?:be there|come out|arrive)|(?:scheduled|booked)\s+(?:for|you for|the visit for)|appointment confirmed|see you (?:on )?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow))\b/i},
 {status:"requested",pattern:/\b(?:could you|can you|would you|please|need(?:s)?|request(?:ing)?|looking for|not working|broken|no heat|no hot water)\b/i},
];
function classify(m:MailRecord,context:boolean):{status:WorkStatus;excerpt:string}|null{
 const replySubject=/^\s*(?:re|fw|fwd)\s*:/i.test(m.subject);
 const text=replySubject?m.body:m.subject+"\n"+m.body;
 const segments=text.split(/(?<=[.!?])\s+|\n+/).filter(Boolean).map(x=>x.trim()).slice(0,180);
 let last:{status:WorkStatus;excerpt:string}|null=null;
 for(const segment of segments){
  if(!context&&!service.test(segment))continue;
  if(/\b(?:if|when|once|after|before)\b.{0,70}\b(?:complete|finished|fixed)\b/i.test(segment)&&! /\b(?:has been|was|is now)\b/i.test(segment))continue;
  if(/\b(?:will|should|plan to|expect to|hope to|aim to|need to)\s+(?:be\s+)?(?:complete|finish|fix|repair|install)(?:d|ed)?\b/i.test(segment)&&! /\b(?:not|unable|waiting|scheduled)\b/i.test(segment))continue;
  for(const rule of statusRules){
    if(!rule.pattern.test(segment))continue;
    if(rule.status==="completed"&&/\b(?:not|never|haven't|hasn't|didn't|isn't|wasn't|won't|will be|should be|planned to)\b.{0,45}\b(?:complete|finished|fixed|resolved|repair|install)/i.test(segment))continue;
    if(rule.status==="requested"&&!(service.test(segment)||serviceIntent(m)))continue;
    last={status:rule.status,excerpt:segment.slice(0,350)};break;
  }
 }
 if(!last&&!replySubject&&serviceIntent(m)&&intent.test(m.subject))last={status:"requested",excerpt:m.subject.slice(0,350)};
 return last;
}
class Groups{
 parent:number[];constructor(size:number){this.parent=Array.from({length:size},(_,i)=>i);}
 root(i:number):number{while(this.parent[i]!==i){this.parent[i]=this.parent[this.parent[i]!]!;i=this.parent[i]!;}return i;}
 join(a:number,b:number){const x=this.root(a),y=this.root(b);if(x!==y)this.parent[y]=x;}
}
const day=24*60*60*1000;
export function analyzeMailbox(messages:MailRecord[]):WorkCandidate[]{
 const ms=[...messages].sort((a,b)=>(a.sentAt?.getTime()??Number.MAX_SAFE_INTEGER)-(b.sentAt?.getTime()??Number.MAX_SAFE_INTEGER)||a.mailKey.localeCompare(b.mailKey));
 const group=new Groups(ms.length);
 const byId=new Map<string,number>(),byRef=new Map<string,number>(),bySubject=new Map<string,number>();
 ms.forEach((m,i)=>{if(m.messageId)byId.set(m.mailboxAddress+"\0"+m.messageId,i);});
 ms.forEach((m,i)=>{
  // Shared reference IDs also join replies if the original message wasn't found in the archive.
  for(const r of m.threadRefs){const k=m.mailboxAddress+"\0"+r;const old=byId.get(k);if(old!==undefined)group.join(old,i);else byId.set(k,i);}
  const external=outsiders(m);
  for(const r of refs(m))for(const contact of external){const k=m.mailboxAddress+"\0"+r+"\0"+contact.email;const old=byRef.get(k);if(old!==undefined)group.join(old,i);else byRef.set(k,i);}
  const subject=normalizeSubject(m.subject);
  if(!generic.has(subject)&&subject.length>=8&&m.sentAt){
   for(const contact of external){const k=m.mailboxAddress+"\0"+subject+"\0"+contact.email;const previous=bySubject.get(k);
    if(previous!==undefined&&ms[previous]!.sentAt&&m.sentAt.getTime()-ms[previous]!.sentAt!.getTime()<=45*day){
      // Explicit distinct work-order numbers should not merge just because subjects repeat.
      const oldRefs=refs(ms[previous]!),newRefs=refs(m);if(!oldRefs.length||!newRefs.length||oldRefs.some(r=>newRefs.includes(r)))group.join(previous,i);
    }bySubject.set(k,i);}
  }
 });
 const clusters=new Map<number,MailRecord[]>();
 ms.forEach((m,i)=>{const r=group.root(i);const a=clusters.get(r)??[];a.push(m);clusters.set(r,a);});
 const candidates:WorkCandidate[]=[];
 for(const thread of clusters.values()){
  if(!thread.some(serviceIntent))continue;
  const evidence:Evidence[]=[], warnings:string[]=[];
  const orderRefs=[...new Set(thread.flatMap(refs))];
  const external=new Map<string,Contact>();
  for(const m of thread)for(const c of outsiders(m)){const existing=external.get(c.email);if(!existing||!existing.name)external.set(c.email,c);}
  const customer=external.size===1?[...external.values()][0]!:null;
  if(external.size!==1)warnings.push(external.size?"Multiple external contacts; confirm the customer.":"No external client identified.");
  if(orderRefs.length>1)warnings.push("Multiple work-order references in this conversation; split or review before publishing.");
  for(const m of thread){const e=classify(m,true);if(e)evidence.push({messageId:m.id,subject:m.subject,sender:m.senderEmail,at:m.sentAt?.toISOString()??null,folder:m.sourceFolder,status:e.status,excerpt:e.excerpt});}
  const dated=evidence.filter(e=>e.at);const recent=dated.at(-1);
  const latest=recent??evidence.at(-1);
  if(evidence.some(e=>!e.at))warnings.push("Some status evidence has no confirmed email date.");
  if(!latest)warnings.push("No explicit status evidence in the email text.");
  const published=[...new Set(thread.map(m=>m.publishedJobId).filter((x):x is string=>Boolean(x)))];
  if(published.length>1)warnings.push("Conversation includes multiple previously published jobs.");
  const anchor=thread[0]!;
  const ref=orderRefs.length===1?orderRefs[0]!:null;
  const key=hash(anchor.mailboxAddress+"\0"+(ref&&customer?ref+"\0"+customer.email:anchor.threadRefs[0]??anchor.messageId??anchor.mailKey));
  const status=orderRefs.length>1||published.length>1||!latest||!recent||evidence.some(e=>!e.at&&e.status!==latest.status)?"needs_review":latest.status;
  const dates=thread.flatMap(m=>m.sentAt?[m.sentAt.toISOString()]:[]);
  const title=thread.find(serviceIntent)?.subject.replace(/^\s*(?:(?:re|fw|fwd)\s*:\s*)+/i,"")||anchor.subject;
  candidates.push({key,localRef:"MAIL-"+key.slice(0,12).toUpperCase(),orderRef:ref,title,customer,status,confidence:status==="needs_review"||!customer?"review":evidence.length>1?"strong":"likely",firstAt:dates[0]??null,lastAt:dates.at(-1)??null,messageCount:thread.length,messageIds:thread.map(m=>m.id),evidence:evidence.slice(-30),warnings,publishedJobId:published.length===1?published[0]!:null,publishedConflict:published.length>1});
 }
 return candidates.sort((a,b)=>(b.lastAt??"").localeCompare(a.lastAt??"")||a.key.localeCompare(b.key));
}
