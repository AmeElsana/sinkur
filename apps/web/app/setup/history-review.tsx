"use client";
import { useState } from "react";
import Link from "next/link";

export type HistoryCandidate={
 id:string;subject:string;sourceName:string;kind:string;customerId:string|null;clientName:string|null;clientEmail:string|null;
 orderRef:string|null;invoiceRef:string|null;documentDate:string|null;documentDescription:string|null;sourceDate:string|null;
 amountCents:number|null;balanceDueCents:number|null;currency:string|null;progress:string|null;invoiceStatus:string|null;
 legacyJobId:string|null;legacyInvoiceId:string|null;excerpt:string;warning:string|null;
};
export type HistoryOptions={customers:{id:string;name:string;email:string|null}[];jobs:{id:string;customerId:string;legacyWorkOrderRef:string|null;status:string;line1:string|null;unit:string|null}[]};
const dollars=(n:number|null)=>n===null?"":(n/100).toFixed(2);
function Form({doc,options,busy,onPublish}:{doc:HistoryCandidate;options:HistoryOptions;busy:boolean;onPublish:(body:Record<string,unknown>)=>void}){
 const [kind,setKind]=useState<"job"|"invoice">(doc.kind==="invoice"?"invoice":"job");
 const matches=options.customers.filter(c=>doc.clientEmail&&c.email?.toLowerCase()===doc.clientEmail.toLowerCase());
 const [customer,setCustomer]=useState(doc.customerId??(matches.length===1?matches[0]!.id:""));
 const [ref,setRef]=useState(doc.kind==="invoice"?doc.invoiceRef??"":doc.orderRef??"");
 const [status,setStatus]=useState(doc.kind==="invoice"?(doc.invoiceStatus==="void"?"void":"opening"):doc.progress==="completed"?"completed":doc.progress==="canceled"?"canceled":doc.progress==="not_started"?"unscheduled":"");
 return <form className="wizard-panel history-form" onSubmit={e=>{
   e.preventDefault();const f=new FormData(e.currentTarget);const cents=(v:FormDataEntryValue|null)=>v===null||String(v).trim()===""?null:Math.round(Number(v)*100);
   onPublish({documentId:doc.id,customerId:customer,kind,reference:ref,eventDate:String(f.get("eventDate")??"")||null,status,description:String(f.get("description")??""),totalCents:cents(f.get("total")),balanceDueCents:cents(f.get("balance")),currency:String(f.get("currency")??""),jobId:String(f.get("jobId")??"")||null,orderRef:String(f.get("orderRef")??"")||null});
 }}>
  <h3>Review {doc.subject}</h3><small>{doc.sourceName}{doc.sourceDate?" · email dated "+doc.sourceDate.slice(0,10):""}</small>
  {doc.warning&&<p role="status">{doc.warning}</p>}
  <label>Import as<select className="input" value={kind} onChange={e=>{const k=e.target.value as "job"|"invoice";setKind(k);setRef(k==="invoice"?doc.invoiceRef??"":doc.orderRef??"");setStatus(k==="invoice"?"opening":"");}}><option value="job">Work order / historical job</option><option value="invoice">Existing invoice (opening snapshot)</option></select></label>
  <label>Customer<select className="input" value={customer} required onChange={e=>setCustomer(e.target.value)}><option value="">Select verified customer</option>{options.customers.map(c=><option key={c.id} value={c.id}>{c.name}{c.email?" · "+c.email:""}</option>)}</select></label>
  <label>{kind==="job"?"Original work order number":"Original invoice number"}<input className="input" required value={ref} maxLength={80} onChange={e=>setRef(e.target.value)}/></label>
  <label>{kind==="job"?"Service date (if known)":"Invoice date (if known)"}<input className="input" type="date" name="eventDate" defaultValue={doc.documentDate?.slice(0,10)??""}/></label>
  {kind==="job"?<>
    <label>Confirmed work order status<select className="input" value={status} required onChange={e=>setStatus(e.target.value)}><option value="">Select status</option><option value="unscheduled">Open / needs scheduling</option><option value="completed">Completed historical job</option><option value="canceled">Canceled historical job</option></select></label>
    <label>Work description<textarea className="input" name="description" defaultValue={doc.documentDescription??doc.subject} maxLength={500} required rows={3}/></label>
    <p>Historical completed or canceled jobs will not schedule a technician or generate a new bill.</p>
  </>:<>
    <label>Original invoice total<input className="input" type="number" name="total" step="0.01" min="0.01" required defaultValue={dollars(doc.amountCents)}/></label>
    <label>Confirmed outstanding balance<input className="input" type="number" name="balance" step="0.01" min="0" required defaultValue={dollars(doc.balanceDueCents)}/></label>
    <label>Currency<select className="input" name="currency" required defaultValue={doc.currency??""}><option value="">Verify currency</option><option value="USD">USD</option>{doc.currency&&doc.currency!=="USD"&&<option disabled value={doc.currency}>{doc.currency} — unsupported for migration</option>}</select></label>
    <label>Invoice disposition<select className="input" value={status} onChange={e=>setStatus(e.target.value)}><option value="opening">Opening balance (derive status from balance)</option><option value="void">Void / canceled invoice</option></select></label>
    <label>Original work-order number, if any<input className="input" name="orderRef" defaultValue={doc.orderRef??""}/></label>
    <label>Link known job (optional)<select className="input" name="jobId" key={customer}>
      <option value="">Match work-order reference if available, otherwise no job</option>
      {options.jobs.filter(j=>j.customerId===customer).map(j=><option value={j.id} key={j.id}>
        {[j.legacyWorkOrderRef ?? j.id.slice(0,8), j.line1, j.unit && "Unit " + j.unit, j.status].filter(Boolean).join(" · ")}
      </option>)}
    </select></label>
    <p>Enter the source's verified balance. Prior amounts paid are opening facts, not new payments. No charge is made by importing.</p>
  </>}
  <details><summary>View source text</summary><pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",maxHeight:"260px",overflow:"auto"}}>{doc.excerpt||"No readable text. Verify against your original source."}</pre></details>
  <button className="btn btn-primary" disabled={busy||!customer||!ref.trim()||!status}>{busy?"Publishing…":kind==="job"?"Publish job":"Publish invoice"}</button>
 </form>;
}
export function HistoryReview({documents,options,busy,onPublish}:{documents:HistoryCandidate[];options:HistoryOptions|null;busy:boolean;onPublish:(body:Record<string,unknown>)=>void}){
 const candidates=documents.filter(d=>!d.legacyJobId&&!d.legacyInvoiceId&&d.kind!=="receipt").sort((a,b)=>Number(a.kind==="invoice")-Number(b.kind==="invoice"));
 const [selected,setSelected]=useState<string|null>(null);
 const doc=candidates.find(d=>d.id===selected);
 const published=documents.filter(d=>d.legacyJobId||d.legacyInvoiceId);
 if(!options)return <p role="alert">An administrator is required to publish historical records.</p>;
 return <>
   <h2>Review work orders and invoices</h2>
   <p>Publish verified history into your native Jobs and Invoices directories. Review work orders first so invoices can link to them by reference. Unverified or unrelated emails remain staged.</p>
   <div className="wizard-table"><table><thead><tr><th>Source</th><th>Detected document</th><th>Reference</th><th>Review</th></tr></thead><tbody>{candidates.map(d=><tr key={d.id}><td>{d.subject}<small>{d.clientName??d.clientEmail??"Unverified customer"}</small></td><td>{d.kind.replaceAll("_"," ")}</td><td>{d.invoiceRef??d.orderRef??"—"}</td><td><button type="button" className="btn" disabled={busy} onClick={()=>setSelected(d.id)}>Review history</button></td></tr>)}</tbody></table></div>
   {doc&&<Form key={doc.id + ":" + doc.customerId} doc={doc} options={options} busy={busy} onPublish={onPublish}/>}
   {!candidates.length&&<p>No pending historical records. Import more email or continue.</p>}
   {published.length>0&&<section><h3>Published history</h3><ul>{published.map(d=><li key={d.id}><Link href={d.legacyInvoiceId?"/invoices/"+d.legacyInvoiceId:"/jobs/"+d.legacyJobId}>{d.invoiceRef??d.orderRef??d.subject}</Link></li>)}</ul></section>}
 </>;
}
