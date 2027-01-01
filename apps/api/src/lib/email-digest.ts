import { createHash } from "node:crypto";
import { simpleParser } from "mailparser";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { docxText, splitMbox } from "./doc-text.js";

export const kinds = ["work_order","receipt","update","invoice","unknown"] as const;
export const statuses = ["not_started","in_progress","blocked","completed","canceled"] as const;
export const maxFile = 4 * 1024 * 1024;
type Source = {sourceName:string; subject:string; sender:string; text:string; fingerprint:string; warning?:string; sourceDate?:Date; contactName?:string; contactEmail?:string};
export function extract(source: Source) {
  const text = source.text.slice(0,40000);
  const input = source.subject + "\n" + text;
  // A filename such as "historic-job-2026.txt" is only a fallback when
  // the document itself has no labeled reference.
  const ref = /^\s*(?:work\s*order|w\.?o\.?|project|job)\s*(?:(?:number|no\.?|id)\s*)?[:#]\s*([A-Z0-9][A-Z0-9-]{1,39})\b/im.exec(text)
    ?? /\b(?:work\s*order|w\.?o\.?|project|job)\s*(?:(?:number|no\.?|id)\s*)?[:#-]\s*([A-Z0-9][A-Z0-9-]{1,39})\b/i.exec(input)
    ?? /\b(WO[- ]\d{2,})\b/i.exec(input);
  const invoiceRef = /^\s*(?:invoice|inv\.?)\s*(?:(?:number|no\.?|id)\s*)?[:#]\s*([A-Z0-9][A-Z0-9-]{1,79})\b/im.exec(text)?.[1]
    ?? /\b(?:invoice|inv\.?)\s*(?:(?:number|no\.?|id)\s*)?[:#-]\s*([A-Z0-9][A-Z0-9-]{1,79})\b/i.exec(input)?.[1]
    ?? /\b(INV[- ]\d{2,})\b/i.exec(input)?.[1] ?? null;
  const kind = /\breceipt\b/i.test(source.subject)||/^\s*receipt\s*$/im.test(text) ? "receipt" : invoiceRef || /\binvoice\b/i.test(source.subject) || /^\s*invoice\s*$/im.test(text) ? "invoice"
    : /\breceipt\b|\bamount paid\b|\btotal paid\b/i.test(input) ? "receipt"
    : /\b(?:progress update|status update)\b/i.test(input) ? "update"
    : /\bwork\s*order\b|\bWO[- ]\d+/i.test(input) ? "work_order" : "unknown";
  const invoiceAmount = /\b(?:invoice total|grand total|total due before payments)\s*[:=]?\s*(USD\s*|CAD\s*|EUR\s*|GBP\s*|\$|€|£)?\s*(\d[\d,]*(?:\.\d{2})?)\b/i.exec(text)
    ?? /^\s*total\s*[:=]?\s*(USD\s*|CAD\s*|EUR\s*|GBP\s*|\$|€|£)?\s*(\d[\d,]*(?:\.\d{2})?)\b/im.exec(text);
  const receiptAmount = /\b(?:grand total|amount paid|receipt total|total paid)\s*[:=]?\s*(USD\s*|CAD\s*|EUR\s*|GBP\s*|\$|€|£)?\s*(\d[\d,]*\.\d{2})\b/i.exec(text)
    ?? /^\s*total\s*[:=]?\s*(USD\s*|CAD\s*|EUR\s*|GBP\s*|\$|€|£)?\s*(\d[\d,]*\.\d{2})\b/im.exec(text);
  const amount=kind==="invoice"?invoiceAmount:receiptAmount;
  const value = amount ? Math.round(Number(amount[2]!.replace(/,/g,""))*100) : null;
  const currency = amount?.[1]?.trim().toUpperCase();
  const clientName = /^(?:customer|client|bill to)(?:\s+name)?\s*:\s*(.{1,180})$/im.exec(text)?.[1]?.trim() ?? null;
  const clientEmail = /^(?:(?:customer|client)\s+email|email)\s*:\s*([\w.+-]+@[\w.-]+\.[A-Z]{2,})/im.exec(text)?.[1] ?? null;
  const clientPhone = /^(?:(?:customer|client)\s+phone|phone|telephone)\s*:\s*([+()0-9. -]{7,30})/im.exec(text)?.[1]?.trim() ?? null;
  const vendor = /^(?:vendor|merchant|supplier|contractor)\s*:\s*(.{1,180})$/im.exec(text)?.[1]?.trim() ?? null;
  const statusText = /^(?:project\s+|work\s+order\s+|invoice\s+)?status\s*:\s*([^\r\n]+)/im.exec(text)?.[1]?.trim().toLowerCase();
  const progress = statusText && /^(?:completed|complete|closed|finished)$/.test(statusText) ? "completed"
    : statusText && /^(?:in progress|started|ongoing|in_progress)$/.test(statusText) ? "in_progress"
    : statusText && /^(?:blocked|on hold|waiting)$/.test(statusText) ? "blocked"
    : statusText && /^(?:not started|open|new|pending)$/.test(statusText) ? "not_started"
    : statusText && /^(?:cancelled|canceled)$/.test(statusText) ? "canceled" : null;
  const finalKind=kind==="unknown"&&progress?"update":kind;
  const invStatus=kind==="invoice"&&statusText ? (/^(?:paid|paid in full)$/.test(statusText)?"paid":/^(?:void|voided|cancelled|canceled)$/.test(statusText)?"void":/^(?:open|issued|unpaid|overdue)$/.test(statusText)?"issued":/^(?:partially paid|partial)$/.test(statusText)?"partially_paid":null):null;
  const cents=(s:string|undefined)=>{if(s===undefined)return null;const n=Math.round(Number(s.replace(/,/g,""))*100);return Number.isSafeInteger(n)&&n>=0&&n<=2147483647?n:null;};
  const balance=cents(/^\s*(?:balance due|amount due|outstanding balance)\s*[:=]?\s*(?:USD|CAD|EUR|GBP|\$|€|£)?\s*(\d[\d,]*(?:\.\d{2})?)\b/im.exec(text)?.[1]);
  const prior=cents(/^\s*(?:amount paid|total paid|previous payments)\s*[:=]?\s*(?:USD|CAD|EUR|GBP|\$|€|£)?\s*(\d[\d,]*(?:\.\d{2})?)\b/im.exec(text)?.[1]);
  const suggestedBalance=balance??(value!==null&&prior!==null&&prior<=value?value-prior:invStatus==="paid"||invStatus==="void"?0:null);
  const dateText=/^\s*(?:job date|service date|completion date|completed date|invoice date|date issued)\s*:\s*(\d{4}-\d{2}-\d{2})\b/im.exec(text)?.[1];
  const documentDate=dateText&&Number.isFinite(Date.parse(dateText))&&new Date(dateText).toISOString().slice(0,10)===dateText?new Date(dateText):null;
  const documentDescription=/^\s*(?:description|work performed|scope|service)\s*:\s*(.{1,500})$/im.exec(text)?.[1]?.trim()??null;
  return {sourceName:source.sourceName.slice(0,250), subject:source.subject.slice(0,500), sender:source.sender.slice(0,500), fingerprint:source.fingerprint,
    clientName:clientName??source.contactName??null, clientEmail:clientEmail??source.contactEmail??null, clientPhone, excerpt:text, sourceDate:source.sourceDate??null, kind:finalKind,invoiceRef:kind==="invoice"?invoiceRef?.toUpperCase().replace(/\s+/g,"-")??null:null,balanceDueCents:kind==="invoice"&&suggestedBalance!==null&&suggestedBalance>=0&&suggestedBalance<=2147483647?suggestedBalance:null,documentDate,documentDescription,invoiceStatus:invStatus, orderRef:ref?.[1]?.toUpperCase().replace(/\s+/g,"-") ?? null, vendor,
    amountCents:(kind==="receipt"||kind==="invoice") && value!==null && Number.isSafeInteger(value) && value<=2147483647 ? value:null,
    currency:(kind==="receipt"||kind==="invoice") ? ({ "$":"USD","€":"EUR","£":"GBP",USD:"USD",CAD:"CAD",EUR:"EUR",GBP:"GBP" } as Record<string,string>)[currency??""]??null :null,
    progress:finalKind==="work_order"||finalKind==="update" ? progress:null, warning:source.warning??null};
}
const hash=(b:Buffer)=>createHash("sha256").update(b).digest("hex");
export async function pdfText(bytes:Buffer) {
  const dir=await mkdtemp(join(tmpdir(),"sinkur-pdf-"));
  try {
    const path=join(dir,"input.pdf");
    await writeFile(path,bytes);
    try {
      const {stdout}=await promisify(execFile)("pdftotext",["-layout",path,"-"],{ timeout:10000,maxBuffer:500000 });
      return stdout.trim();
    } catch (error) {
      // Portable installations do not require Poppler. Read text using the local PDF.js parser.
      const pdfjs=await import("pdfjs-dist/legacy/build/pdf.mjs");
      const task=pdfjs.getDocument({data:new Uint8Array(bytes),disableFontFace:true,useSystemFonts:false,stopAtErrors:true});
      const deadline=setTimeout(()=>void task.destroy(),12000);
      try {
        const pdf=await task.promise;
        if(pdf.numPages>50)throw new Error("PDF exceeds 50-page portable extraction limit");
        const pages:string[]=[];
        for(let i=1;i<=pdf.numPages;i++){
          const page=await pdf.getPage(i);
          const content=await page.getTextContent();
          const text=content.items.map(item=>"str" in item?item.str+(item.hasEOL?"\n":" "):"").join("");
          pages.push(text);
          if(pages.reduce((sum,t)=>sum+t.length,0)>500000)break;
        }
        return pages.join("\n").trim();
      }finally{clearTimeout(deadline);await task.destroy();}
    }
  } finally { await rm(dir,{recursive:true,force:true}); }
}
async function document(name:string,bytes:Buffer,subject:string,sender:string,contentType="",sourceDate?:Date) {
  let text="",warning:string|undefined;
  if(bytes.length>maxFile) warning="Attachment exceeds 4 MB; review manually.";
  else if (/\.pdf$/i.test(name)||contentType==="application/pdf") {
    try { text=await pdfText(bytes); if(!text) warning="Scanned PDF or no readable text. Review manually."; }
    catch { warning="PDF text extraction failed. Verify the source and enter details manually."; }
  } else if (/\.docx$/i.test(name)||contentType.includes("wordprocessingml")) {
    text=docxText(bytes)??""; if(!text) warning="Word document could not be read. Review manually.";
  } else if (/\.(txt|csv)$/i.test(name)||contentType==="text/plain"||contentType==="text/csv") text=bytes.toString("utf8");
  else warning="Unsupported attachment; enter relevant details manually.";
  return extract({sourceName:name,subject,sender,text,fingerprint:hash(bytes),warning,sourceDate});
}
export async function digestFile(name:string,bytes:Buffer):Promise<ReturnType<typeof extract>[]> {
  if(bytes.length>maxFile) throw new Error("File exceeds 4 MB");
  if(/\.mbox$/i.test(name)){const out=[];for(const [i,m] of splitMbox(bytes).slice(0,200).entries())out.push(...await digestFile(`${name}#${i+1}.eml`,m));return out;}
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
