import type { FieldBillableLine, FieldPhoto } from "@sinkur/db";

export function parseReport(input:unknown){
 const b=input as {notes?:unknown;submissionKey?:unknown;lines?:unknown;photos?:unknown;confirmed?:unknown};
 if(!b||b.confirmed!==true||typeof b.notes!=="string"||!b.notes.trim()||b.notes.length>12000||
  typeof b.submissionKey!=="string"||!/^[-a-zA-Z0-9]{10,80}$/.test(b.submissionKey))throw new Error("Confirm your nonempty service notes before saving.");
 if(!Array.isArray(b.lines)||b.lines.length>30||!Array.isArray(b.photos)||b.photos.length>3)throw new Error("Up to 30 billable lines and 3 photos are supported.");
 const lines=b.lines.map((raw:unknown):FieldBillableLine=>{
  const r=raw as Partial<FieldBillableLine>;
  if(!r||!(r.kind==="part"||r.kind==="labor")||typeof r.description!=="string"||!r.description.trim()||r.description.length>200||
   typeof r.quantity!=="number"||!Number.isFinite(r.quantity)||r.quantity<=0||r.quantity>1000||Math.abs(r.quantity*100-Math.round(r.quantity*100))>1e-7||
   typeof r.unitPriceCents!=="number"||!Number.isInteger(r.unitPriceCents)||r.unitPriceCents<0||r.unitPriceCents>10000000)throw new Error("Every line needs a kind, description, positive quantity (up to two decimals), and an explicitly entered nonnegative price.");
  return {kind:r.kind,description:r.description.trim(),quantity:r.quantity,unitPriceCents:r.unitPriceCents};
 });
 if(invoicePreview(lines).totalCents>1000000000)throw new Error("Invoice total exceeds supported bounds.");
 const photos=b.photos.map((raw:unknown):FieldPhoto=>{
  const r=raw as Partial<FieldPhoto>;
  if(!r||!(r.mime==="image/jpeg"||r.mime==="image/png"||r.mime==="image/webp")||typeof r.data!=="string"||r.data.length>2*1024*1024||
   !/^[a-zA-Z0-9+/]+={0,2}$/.test(r.data)||r.data.length%4!==0||typeof r.caption!=="string"||!r.caption.trim()||r.caption.length>300)throw new Error("Each photo needs a caption and must be JPEG, PNG or WebP under 1.5 MiB.");
  const data=Buffer.from(r.data,"base64");
  const valid=r.mime==="image/jpeg"?data[0]===255&&data[1]===216&&data[2]===255:
    r.mime==="image/png"?data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):
      data.subarray(0,4).toString()==="RIFF"&&data.subarray(8,12).toString()==="WEBP";
  if(!valid||data.length>1536*1024)throw new Error("Photo content does not match the accepted image format.");
  return {mime:r.mime,data:r.data,caption:r.caption.trim()};
 });
 return {notes:b.notes.trim(),submissionKey:b.submissionKey,lines,photos};
}
export function invoicePreview(lines:FieldBillableLine[]){
 const items=lines.map(l=>({description:`${l.kind==="part"?"Part":"Labor"}: ${l.description} (× ${l.quantity})`,amountCents:Math.round(l.quantity*l.unitPriceCents)}));
 return {items,totalCents:items.reduce((n,l)=>n+l.amountCents,0)};
}
