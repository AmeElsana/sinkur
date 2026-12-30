import { createHash } from "node:crypto";
import { simpleParser } from "mailparser";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const kinds = ["work_order","receipt","update","unknown"] as const;
export const statuses = ["not_started","in_progress","blocked","completed","canceled"] as const;
export const maxFile = 4 * 1024 * 1024;
type Source = {sourceName:string; subject:string; sender:string; text:string; fingerprint:string; warning?:string; sourceDate?:Date; contactName?:string; contactEmail?:string};
export function extract(source: Source) {
  const text = source.text.slice(0,40000);
  const input = source.subject + "\n" + text;
  const ref = /\b(?:work\s*order|w\.?o\.?|project|job)\s*(?:(?:number|no\.?|id)\s*)?[:#-]\s*([A-Z0-9][A-Z0-9-]{1,39})\b/i.exec(input)
    ?? /\b(WO[- ]\d{2,})\b/i.exec(input);
  const amount = /\b(?:grand total|amount paid|receipt total|total paid)\s*[:=]?\s*(USD\s*|CAD\s*|EUR\s*|GBP\s*|\$|€|£)?\s*(\d[\d,]*\.\d{2})\b/i.exec(text)
    ?? /^\s*total\s*[:=]?\s*(USD\s*|CAD\s*|EUR\s*|GBP\s*|\$|€|£)?\s*(\d[\d,]*\.\d{2})\b/im.exec(text);
  const value = amount ? Math.round(Number(amount[2]!.replace(/,/g,""))*100) : null;
  const currency = amount?.[1]?.trim().toUpperCase();
  const clientName = /^(?:customer|client)(?:\s+name)?\s*:\s*(.{1,180})$/im.exec(text)?.[1]?.trim() ?? null;
  const clientEmail = /^(?:(?:customer|client)\s+email|email)\s*:\s*([\w.+-]+@[\w.-]+\.[A-Z]{2,})/im.exec(text)?.[1] ?? null;
  const clientPhone = /^(?:(?:customer|client)\s+phone|phone|telephone)\s*:\s*([+()0-9. -]{7,30})/im.exec(text)?.[1]?.trim() ?? null;
  const vendor = /^(?:vendor|merchant|supplier|contractor)\s*:\s*(.{1,180})$/im.exec(text)?.[1]?.trim() ?? null;
  const statusText = /^(?:project\s+|work\s+order\s+)?status\s*:\s*([^\r\n]+)/im.exec(text)?.[1]?.trim().toLowerCase();
  const progress = statusText && /^(?:completed|complete|closed|finished)$/.test(statusText) ? "completed"
    : statusText && /^(?:in progress|started|ongoing|in_progress)$/.test(statusText) ? "in_progress"
    : statusText && /^(?:blocked|on hold|waiting)$/.test(statusText) ? "blocked"
    : statusText && /^(?:not started|open|new|pending)$/.test(statusText) ? "not_started"
    : statusText && /^(?:cancelled|canceled)$/.test(statusText) ? "canceled" : null;
  const kind = /\breceipt\b|\bamount paid\b|\btotal paid\b/i.test(input) ? "receipt"
    : /\b(?:progress update|status update)\b/i.test(input) ? "update"
    : /\bwork\s*order\b|\bWO[- ]\d+/i.test(input) ? "work_order" : progress ? "update" : "unknown";
  return {sourceName:source.sourceName.slice(0,250), subject:source.subject.slice(0,500), sender:source.sender.slice(0,500), fingerprint:source.fingerprint,
    clientName:clientName??source.contactName??null, clientEmail:clientEmail??source.contactEmail??null, clientPhone, excerpt:text, sourceDate:source.sourceDate??null, kind, orderRef:ref?.[1]?.toUpperCase().replace(/\s+/g,"-") ?? null, vendor,
    amountCents:kind==="receipt" && value!==null && Number.isSafeInteger(value) && value<=2147483647 ? value:null,
    currency:kind==="receipt" ? ({ "$":"USD","€":"EUR","£":"GBP",USD:"USD",CAD:"CAD",EUR:"EUR",GBP:"GBP" } as Record<string,string>)[currency??""]??null :null,
    progress:kind==="work_order"||kind==="update" ? progress:null, warning:source.warning??null};
}
const hash=(b:Buffer)=>createHash("sha256").update(b).digest("hex");
async function pdfText(bytes:Buffer) {
  const dir=await mkdtemp(join(tmpdir(),"sinkur-pdf-"));
  try {
    const path=join(dir,"input.pdf");
    await writeFile(path,bytes);
    const {stdout}=await promisify(execFile)("pdftotext",["-layout",path,"-"],{ timeout:10000,maxBuffer:500000 });
    return stdout.trim();
  } finally { await rm(dir,{recursive:true,force:true}); }
}
async function document(name:string,bytes:Buffer,subject:string,sender:string,contentType="",sourceDate?:Date) {
  let text="",warning:string|undefined;
  if(bytes.length>maxFile) warning="Attachment exceeds 4 MB; review manually.";
  else if (/\.pdf$/i.test(name)||contentType==="application/pdf") {
    try { text=await pdfText(bytes); if(!text) warning="Scanned PDF or no readable text. Review manually."; }
    catch { warning="PDF text extraction failed. Install pdftotext or enter details manually."; }
  } else if (/\.(txt|csv)$/i.test(name)||contentType==="text/plain"||contentType==="text/csv") text=bytes.toString("utf8");
  else warning="Unsupported attachment; enter relevant details manually.";
  return extract({sourceName:name,subject,sender,text,fingerprint:hash(bytes),warning,sourceDate});
}
export async function digestFile(name:string,bytes:Buffer) {
  if(bytes.length>maxFile) throw new Error("File exceeds 4 MB");
  if(!/\.eml$/i.test(name)) return [await document(name,bytes,name,"")];
  const mail=await simpleParser(bytes,{skipImageLinks:true,skipHtmlToText:false});
  const subject=mail.subject??name, sender=mail.from?.text??"";
  const contact=mail.from?.value[0];
  const output=[extract({sourceName:name,subject,sender,text:mail.text??"",fingerprint:hash(bytes),sourceDate:mail.date&&Number.isFinite(mail.date.getTime())?mail.date:undefined,contactName:contact?.name||undefined,contactEmail:contact?.address,warning:mail.text?undefined:"No readable email body."})];
  for(const a of mail.attachments.slice(0,12)) {
    // Attachment classification uses its own content, not unrelated email-subject keywords.
    const parsed=await document(a.filename??"attachment",a.content,a.filename??"attachment",sender,a.contentType,mail.date&&Number.isFinite(mail.date.getTime())?mail.date:undefined);
    if(!parsed.orderRef) parsed.orderRef=output[0]!.orderRef;
    output.push(parsed);
  }
  if(mail.attachments.length>12) output[0]!.warning="Only first 12 attachments processed; review remaining attachments.";
  return output;
}
