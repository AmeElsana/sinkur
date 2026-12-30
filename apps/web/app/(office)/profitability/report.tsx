"use client";
import {useState} from "react";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {PageHeader} from "@/components/page-header";
import {formatMoney} from "@/lib/display";
import "./profitability.css";
type Coverage={materials:boolean;labor:boolean;other:boolean;billing:boolean;confirmedAt:string};
type Entry={id:string;category:string;description:string;amountCents:number;minutes:number|null;hourlyRateCents:number|null;receiptId:string|null;voidedAt:string|null;version:number};
type Job={id:string;status:string;customerId:string;customerName:string;legacyWorkOrderRef:string|null;legacyDescription:string|null;billedCents:number;openingPaidCents:number;liveCollectedCents:number;collectedCents:number;outstandingCents:number;materialCents:number;laborCents:number;otherCents:number;totalCostCents:number;marginCents:number;marginPercent:number|null;complete:boolean;flags:string[];coverage:Coverage|null;costs:Entry[];audit:{id:string;action:string;reason:string;actorSubject:string;createdAt:string;beforeValues?:{amountCents?:number}|null;afterValues?:{amountCents?:number}|null}[]};
type Receipt={id:string;customerId:string|null;orderRef:string|null;subject:string;sourceName:string;vendor:string|null;amountCents:number;currency:string};
export type Report={jobs:Job[];receipts:Receipt[];unlinkedInvoiceCount:number};
const money=formatMoney;
function cents(value:FormDataEntryValue|null){const raw=String(value??"").trim();return raw!==""&&Number.isFinite(Number(raw))?Math.round(Number(raw)*100):null;}
async function mutate(path:string,method:string,body:unknown){
 const res=await fetch("/api/profitability/"+path,{method,headers:{"content-type":"application/json"},body:JSON.stringify(body)});
 const out=await res.json();if(!res.ok)throw new Error(out.message??String(out.error??"Unable to save").replaceAll("_"," "));return out;
}
function CostForm({entry,jobId,busy,onSubmit,onCancel}:{entry?:Entry;jobId:string;busy:boolean;onSubmit:(path:string,method:string,body:unknown)=>void;onCancel?:()=>void}){
 const [category,setCategory]=useState(entry?.category??"materials");
 return <form className="profit-form" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);onSubmit(entry?"costs/"+entry.id:"costs",entry?"PATCH":"POST",{jobId,category,description:f.get("description"),amountCents:cents(f.get("amount")),minutes:Number(f.get("minutes")),hourlyRateCents:cents(f.get("rate")),version:entry?.version,reason:f.get("reason")});}}>
 <h3>{entry?"Correct cost":"Record documented cost"}</h3>
 <label>Category<select className="input" value={category} onChange={e=>setCategory(e.target.value)}><option value="materials">Materials</option><option value="labor">Labor</option><option value="other">Other direct expense</option></select></label>
 <label>Description<input className="input" name="description" required maxLength={500} defaultValue={entry?.description}/></label>
 {category==="labor"?<><label>Actual minutes worked<input name="minutes" className="input" type="number" min="1" step="1" required defaultValue={entry?.minutes??""}/></label><label>Actual labor cost per hour (USD)<input name="rate" className="input" type="number" min="0" step=".01" required defaultValue={entry?.hourlyRateCents===null||entry?.hourlyRateCents===undefined?"":entry.hourlyRateCents/100}/></label></>:<label>Documented cost (USD)<input name="amount" className="input" type="number" min="0" step=".01" required defaultValue={entry?entry.amountCents/100:""}/></label>}
 <label>{entry?"Correction reason":"Source / note (optional)"}<input name="reason" className="input" required={Boolean(entry)} maxLength={500}/></label><div className="profit-actions"><button className="btn btn-primary" disabled={busy}>{entry?"Save correction":"Record cost"}</button>{onCancel&&<button type="button" className="btn" onClick={onCancel}>Cancel</button>}</div>
 </form>;
}
function JobDetail({job,receipts,busy,onSubmit}:{job:Job;receipts:Receipt[];busy:boolean;onSubmit:(path:string,method:string,body:unknown)=>void}){
 const [edit,setEdit]=useState<string|null>(null),[reverse,setReverse]=useState<string|null>(null);
 const available=receipts.filter(r=>!r.customerId||r.customerId===job.customerId);
 return <section className="profit-detail">
 <h2><Link href={"/jobs/"+job.id}>{job.legacyWorkOrderRef??job.id.slice(0,8)} · {job.customerName}</Link></h2>
 <p className="profit-muted">Outstanding: {money(job.outstandingCents)} · Collected: {money(job.collectedCents)} ({money(job.openingPaidCents)} migrated opening paid; {money(job.liveCollectedCents)} recorded payments).</p>
 <p className="profit-muted">Billed revenue only. Drafts and voids excluded. Margin subtracts documented job costs, not tax or general business overhead.</p>
 <div className="profit-actions"><span>Materials {money(job.materialCents)}</span><span>Labor {money(job.laborCents)}</span><span>Other {money(job.otherCents)}</span><strong>{job.complete?"Reviewed margin":"Provisional margin"} {money(job.marginCents)}</strong></div>
 <div className="profit-table"><table className="data-table"><thead><tr><th>Cost</th><th>Category</th><th>Amount</th><th>Action</th></tr></thead><tbody>{job.costs.map(c=><tr key={c.id}><td>{c.description}{c.receiptId&&<small> · Receipt</small>}{c.voidedAt&&<small> · Reversed</small>}</td><td>{c.category}{c.minutes!==null&&<small> · {c.minutes} min × {money(c.hourlyRateCents??0)}/hr</small>}</td><td>{money(c.amountCents)}</td><td>{!c.voidedAt&&<div className="profit-actions">{!c.receiptId&&<button className="btn" type="button" onClick={()=>{setEdit(c.id);setReverse(null);}}>Correct</button>}<button className="btn" type="button" onClick={()=>{setReverse(c.id);setEdit(null);}}>Reverse</button></div>}</td></tr>)}</tbody></table></div>
 {edit&&job.costs.find(c=>c.id===edit)&&<CostForm entry={job.costs.find(c=>c.id===edit)} jobId={job.id} busy={busy} onSubmit={(p,m,b)=>{onSubmit(p,m,b);setEdit(null);}} onCancel={()=>setEdit(null)}/>}
 {reverse&&<form className="profit-form" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget),row=job.costs.find(c=>c.id===reverse);onSubmit("costs/"+reverse,"PATCH",{version:row?.version,void:true,reason:f.get("reason")});setReverse(null);}}><h3>Reverse cost entry</h3><p>The original cost and correction will remain in the audit trail.</p><label>Reason<input className="input" name="reason" required maxLength={500}/></label><button className="btn btn-primary" disabled={busy}>Confirm reversal</button><button className="btn" type="button" onClick={()=>setReverse(null)}>Cancel</button></form>}
 <CostForm jobId={job.id} busy={busy} onSubmit={onSubmit}/>
 <form className="profit-form" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);onSubmit("costs","POST",{jobId:job.id,receiptId:f.get("receiptId"),category:f.get("category"),reason:"Reviewed receipt linked to job"});}}>
 <h3>Link reviewed USD expense receipt</h3><p>Choose the receipt only if the expense belongs to this job and has not been recorded manually. Reversed links remain auditable.</p><label>Receipt<select className="input" name="receiptId" required><option value="">Choose receipt</option>{available.map(r=><option value={r.id} key={r.id}>{r.vendor??r.subject??r.sourceName} · {money(r.amountCents)}{r.orderRef?" · "+r.orderRef:""}</option>)}</select></label><label>Category<select className="input" name="category"><option value="materials">Materials</option><option value="other">Other direct expense</option></select></label><button className="btn btn-primary" disabled={busy||!available.length}>Link receipt</button></form>
 <form key={job.coverage?.confirmedAt??"unconfirmed"} className="profit-form" onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);onSubmit("coverage","POST",{jobId:job.id,materials:f.has("materials"),labor:f.has("labor"),other:f.has("other"),billing:f.has("billing"),reason:f.get("reason")});}}>
 <h3>Reconcile completeness</h3><p>Confirm categories only when all actual expenses and invoices are accounted for, including confirmed zero costs. Editing costs invalidates this review.</p>
 {(["materials","labor","other","billing"] as const).map(k=><label className="profit-check" key={k}><input type="checkbox" name={k} defaultChecked={Boolean(job.coverage?.[k])}/>All {k==="billing"?"billing":k+" costs"} accounted for</label>)}<label>Review note<input className="input" name="reason" required maxLength={500}/></label><button className="btn btn-primary" disabled={busy}>Save reconciliation</button>
 </form>
 <details><summary>Cost audit trail ({job.audit.length})</summary><ul>{job.audit.map(a=><li key={a.id}>{a.createdAt.slice(0,10)} · {a.action.replaceAll("_"," ")} · {a.actorSubject}: {a.reason}{a.beforeValues?.amountCents!==undefined&&" · Before "+money(a.beforeValues.amountCents)}{a.afterValues?.amountCents!==undefined&&" · After "+money(a.afterValues.amountCents)}</li>)}</ul></details>
 </section>;
}
export function Profitability({data}:{data:Report|null}){
 const router=useRouter(),[selected,setSelected]=useState(""),[notice,setNotice]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const job=data?.jobs.find(j=>j.id===selected);
 async function save(path:string,method:string,body:unknown){setBusy(true);setError("");setNotice("");try{await mutate(path,method,body);setNotice("Saved. Job profitability recalculated.");router.refresh();}catch(e){setError(e instanceof Error?e.message:"Unable to save");}finally{setBusy(false);}}
 return <main className="profit-page"><PageHeader title="Job profitability" lead="Actual billed revenue versus documented expenses. No estimates or guessed costs."/>
 {!data?<p role="alert">Profitability report unavailable. Check office access and the local API.</p>:<>
 <p className="profit-muted">USD only. {data.unlinkedInvoiceCount} issued invoice(s) without a native job are excluded. Collected includes migrated opening-paid balances.</p>
 <div className="profit-table"><table className="data-table"><thead><tr><th>Job</th><th>Billed</th><th>Collected</th><th>Outstanding</th><th>Documented cost</th><th>Margin</th><th>Coverage</th><th>Review</th></tr></thead><tbody>{data.jobs.map(j=><tr key={j.id}><td><Link href={"/jobs/"+j.id}>{j.legacyWorkOrderRef??j.id.slice(0,8)}</Link><small>{j.customerName} · {j.status.replaceAll("_"," ")}</small></td><td>{money(j.billedCents)}</td><td>{money(j.collectedCents)}</td><td>{money(j.outstandingCents)}</td><td>{money(j.totalCostCents)}</td><td>{money(j.marginCents)}<small>{j.marginPercent===null?"No billed revenue":j.marginPercent.toFixed(1)+"%"}</small></td><td>{j.complete?"Reviewed":"Incomplete / provisional"}<small>{j.flags.join(" · ")}</small></td><td><button className="btn" onClick={()=>{setSelected(j.id);setNotice("");setError("");}}>Review costs</button></td></tr>)}</tbody></table></div>
 {!data.jobs.length&&<p>No native jobs yet.</p>}{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}{job&&<JobDetail key={job.id} job={job} receipts={data.receipts} busy={busy} onSubmit={(p,m,b)=>void save(p,m,b)}/>}
 </>}</main>;
}
