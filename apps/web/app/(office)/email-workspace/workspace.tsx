"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import "./workspace.css";

type Doc={id:string;sourceName:string;subject:string;sender:string;excerpt:string;kind:string;orderRef:string|null;vendor:string|null;amountCents:number|null;currency:string|null;progress:string|null;warning:string|null;reviewedAt:string|null;sourceDate:string|null;createdAt:string;invoiceRef:string|null;legacyInvoiceId:string|null;legacyJobId:string|null;customerId:string|null};
export type Workspace={documents:Doc[];imapConfigured:boolean};
const statuses=["not_started","in_progress","blocked","completed","canceled"];
const label=(s:string|null)=>s?s.replaceAll("_"," "):"Not specified";
const money=(c:number|null,cur:string|null)=>c===null?"—":`${cur??"?"} ${(c/100).toFixed(2)}`;
const toBase64=(file:File)=>new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onerror=reject;reader.onload=()=>resolve(String(reader.result).split(",")[1]??"");reader.readAsDataURL(file);});
async function command(path:string,method:string,body:unknown){
 const response=await fetch("/api/email-workspace/"+path,{method,headers:{"content-type":"application/json"},body:JSON.stringify(body)});
 const result=await response.json();if(!response.ok)throw new Error(result.message??result.error??"Request failed");return result;
}
function Review({doc,close,onSave}:{doc:Doc;close:()=>void;onSave:()=>void}){
 const [kind,selectKind]=useState(doc.kind==="unknown"?"work_order":doc.kind),[pending,setPending]=useState(false),[error,setError]=useState("");
 return <form className="digest-review" onSubmit={async event=>{
   event.preventDefault();setPending(true);setError("");const f=new FormData(event.currentTarget);
   const raw=String(f.get("amount")??"");const amount=raw===""?null:Math.round(Number(raw)*100);
   try{await command("documents/"+doc.id,"PATCH",{kind,orderRef:String(f.get("ref")??"").trim()||null,vendor:String(f.get("vendor")??"").trim()||null,amountCents:kind==="receipt"?amount:null,currency:kind==="receipt"?String(f.get("currency")??"").trim().toUpperCase()||null:null,progress:kind!=="receipt"?String(f.get("progress")??"")||null:null});onSave();}catch(e){setError(e instanceof Error?e.message:"Unable to save");}finally{setPending(false);}
 }}>
  <h3>Review document</h3><p className="digest-muted">{doc.subject} · {doc.sender||doc.sourceName}</p>
  {doc.warning&&<p role="status">{doc.warning}</p>}
  <div className="digest-fields">
   <label>Document type<select className="input" value={kind} onChange={e=>selectKind(e.target.value)}><option value="work_order">Work order</option><option value="receipt">Receipt</option><option value="update">Progress update</option></select></label>
   <label>Work order / project reference<input className="input" name="ref" defaultValue={doc.orderRef??""} required={kind!=="receipt"} maxLength={80}/></label>
   <label>Vendor / contractor<input className="input" name="vendor" defaultValue={doc.vendor??""} maxLength={180}/></label>
   {kind==="receipt"?<><label>Receipt amount<input name="amount" className="input" type="number" min="0" step="0.01" defaultValue={doc.amountCents===null?"":doc.amountCents/100} required/></label><label>Currency<input name="currency" className="input" defaultValue={doc.currency??"USD"} maxLength={3} required/></label></>:<label>Project status<select className="input" name="progress" defaultValue={doc.progress??""}><option value="">Not specified</option>{statuses.map(s=><option value={s} key={s}>{label(s)}</option>)}</select></label>}
  </div><details><summary>Source text</summary><pre className="digest-source">{doc.excerpt||"No readable text. Refer to the original email or document."}</pre></details>
  {error&&<p role="alert">{error}</p>}<div className="digest-actions"><button className="btn btn-primary" disabled={pending}>{pending?"Saving…":"Confirm document"}</button><button className="btn" type="button" onClick={close}>Cancel</button></div>
 </form>;
}
export function EmailWorkspace({data}:{data:Workspace|null}){
 const router=useRouter();const [busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[error,setError]=useState(""),[review,setReview]=useState<string|null>(null),[files,setFiles]=useState<File[]>([]),[paste,setPaste]=useState("");
 const docs=data?.documents??[],confirmed=docs.filter(d=>d.reviewedAt),pending=docs.filter(d=>!d.reviewedAt),receipts=confirmed.filter(d=>d.kind==="receipt");
 const refs=[...new Set(confirmed.filter(d=>(d.kind==="work_order"||d.kind==="update")&&d.orderRef).map(d=>d.orderRef!))];
 const projects=refs.map(ref=>{const updates=confirmed.filter(d=>d.orderRef===ref&&(d.kind==="work_order"||d.kind==="update")).sort((a,b)=>Date.parse(b.sourceDate??b.createdAt)-Date.parse(a.sourceDate??a.createdAt));const latest=updates.find(d=>d.progress);const r=receipts.filter(d=>d.orderRef===ref);return {ref,progress:latest?.progress??null,source:latest?.subject??updates[0]?.subject??"",documents:updates.length,receipts:r};});
 const totals=(items:Doc[])=>Object.entries(items.reduce<Record<string,number>>((acc,d)=>{if(d.amountCents!==null&&d.currency)acc[d.currency]=(acc[d.currency]??0)+d.amountCents;return acc;},{})).map(([cur,cents])=>money(cents,cur)).join(" · ")||"—";
 async function run(task:()=>Promise<{added:number;duplicates:number;errors?:{message:string}[];skipped?:number}>){setBusy(true);setError("");setNotice("");try{const r=await task();setNotice(`Imported ${r.added} · ${r.duplicates} duplicate(s) · ${(r.errors?.length??0)+(r.skipped??0)} skipped. Review new documents below.`);router.refresh();}catch(e){setError(e instanceof Error?e.message:"Could not import");}finally{setBusy(false);}}
 return <main className="digest-page">
 <header className="page-header"><p className="page-eyebrow">Office / Email workspace</p><h1 className="page-title">Project inbox</h1><p className="page-lead">Import work orders, review receipts, and track project status from your email. Data stays on this installation.</p><div className="digest-actions"><Link className="btn" href="/mailbox-analysis">Analyze entire company mailbox</Link><Link className="btn" href="/setup?import=clients">Import clients from email</Link></div></header>
 {!data&&<p role="alert">Workspace unavailable. Check that the local API and database are running and migrations have been applied.</p>}
 <section className="digest-import"><h2>Import documents</h2><p className="digest-muted">Export email as .eml, or upload PDF receipts and text documents. Up to 4 MB each, 20 MB per batch. Text-based PDFs are supported; scans need manual review.</p>
 <div className="digest-actions"><label className="digest-upload">Choose files<input aria-label="Choose files" type="file" multiple accept=".eml,.pdf,.txt,.csv" onChange={e=>setFiles(Array.from(e.target.files??[]))}/></label><button className="btn btn-primary" disabled={!files.length||busy||!data} onClick={()=>void run(async()=>{if(files.length>20||files.some(f=>f.size>4*1024*1024)||files.reduce((n,f)=>n+f.size,0)>20*1024*1024)throw new Error("Files exceed import limits.");const body=await Promise.all(files.map(async f=>({name:f.name,data:await toBase64(f)})));return command("import","POST",{files:body});})}>Import files</button><button className="btn" disabled={!data?.imapConfigured||busy} onClick={()=>void run(()=>command("sync","POST",{}))}>Sync inbox</button></div>
 {!data?.imapConfigured&&<small className="digest-muted">Optional inbox sync: configure IMAP in your local environment.</small>}
 <details><summary>Paste an email or work order</summary><label className="digest-paste">Email text<textarea className="input" rows={5} value={paste} onChange={e=>setPaste(e.target.value)}/></label><button className="btn" disabled={!paste.trim()||busy||!data} onClick={()=>void run(async()=>{const file=new File([paste],"pasted-email.txt",{type:"text/plain"});return command("import","POST",{files:[{name:file.name,data:await toBase64(file)}]});})}>Digest text</button></details>
 {busy&&<p role="status">Processing documents locally…</p>}{notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}</section>
 <div className="digest-summary"><span><strong>{projects.length}</strong> Projects</span><span><strong>{pending.length}</strong> To review</span><span><strong>{receipts.length}</strong> Confirmed receipts</span><span><strong>{totals(receipts)}</strong> Receipt total</span></div>
 <section><h2>Review queue <small>{pending.length}</small></h2><div className="digest-table"><table><thead><tr><th>Source</th><th>Suggested type</th><th>Reference</th><th>Action</th></tr></thead><tbody>{pending.map(d=><tr key={d.id}><td>{d.subject}<small>{d.warning??d.sender??d.sourceName}</small></td><td>{label(d.kind)}</td><td>{d.invoiceRef??d.orderRef??"—"}</td><td>{d.kind==="invoice"?<Link className="btn" href="/setup?import=clients">Review invoice history</Link>:<button className="btn" onClick={()=>setReview(d.id)}>Review</button>}</td></tr>)}</tbody></table>{!pending.length&&<p className="digest-empty">No documents awaiting review.</p>}</div></section>
 {review&&docs.find(d=>d.id===review)&&<Review key={review} doc={docs.find(d=>d.id===review)!} close={()=>setReview(null)} onSave={()=>{setReview(null);router.refresh();}}/>}
 <section><h2>Projects</h2><div className="digest-table"><table><thead><tr><th>Work order</th><th>Progress</th><th>Latest status source</th><th>Receipts</th><th>Expenses</th></tr></thead><tbody>{projects.map(p=><tr key={p.ref}><td>{p.ref}</td><td><span className="digest-status">{label(p.progress)}</span></td><td>{p.source}</td><td>{p.receipts.length}</td><td>{totals(p.receipts)}</td></tr>)}</tbody></table>{!projects.length&&<p className="digest-empty">Confirm a work order or progress update to start tracking a project.</p>}</div></section>
 <section><h2>Receipt register</h2><div className="digest-table"><table><thead><tr><th>Receipt</th><th>Vendor</th><th>Reference</th><th>Amount</th><th>Action</th></tr></thead><tbody>{receipts.map(d=><tr key={d.id}><td>{d.subject}</td><td>{d.vendor??"—"}</td><td>{d.orderRef??"Unmatched"}</td><td>{money(d.amountCents,d.currency)}</td><td><button className="btn" onClick={()=>setReview(d.id)}>Edit</button></td></tr>)}</tbody></table>{!receipts.length&&<p className="digest-empty">No confirmed receipts.</p>}</div></section>
 <section><h2>Confirmed work orders & updates</h2><div className="digest-table"><table><thead><tr><th>Source</th><th>Reference</th><th>Status</th><th>Action</th></tr></thead><tbody>{confirmed.filter(d=>d.kind==="work_order"||d.kind==="update").map(d=><tr key={d.id}><td>{d.subject}</td><td>{d.orderRef}</td><td>{label(d.progress)}</td><td>{d.legacyJobId?<Link href={"/jobs/"+d.legacyJobId}>View job</Link>:<button className="btn" onClick={()=>setReview(d.id)}>Edit</button>}</td></tr>)}</tbody></table></div></section>
 <section><h2>Imported invoices</h2><div className="digest-table"><table><thead><tr><th>Invoice</th><th>Reference</th><th>Original amount</th><th>Record</th></tr></thead><tbody>{confirmed.filter(d=>d.kind==="invoice").map(d=><tr key={d.id}><td>{d.subject}</td><td>{d.invoiceRef??"—"}</td><td>{money(d.amountCents,d.currency)}</td><td>{d.legacyInvoiceId?<Link href={"/invoices/"+d.legacyInvoiceId}>View invoice</Link>:"Pending"}</td></tr>)}</tbody></table></div></section>
 </main>;
}
