"use client";
import Link from "next/link";
import {useEffect,useState} from "react";
import {PageHeader} from "@/components/page-header";
type Line={kind:"part"|"labor";description:string;quantity:number;unitPriceCents:number};
type EditLine={kind:"part"|"labor";description:string;quantity:string;price:string};
type Photo={mime:"image/jpeg"|"image/png"|"image/webp";data:string;caption:string};
type Job={id:string;status:string;customer:string;reference:string|null};
type Preview={items:{description:string;amountCents:number}[];totalCents:number};
type Report={id:string;notes:string;billableLines:Line[];photos:Photo[];authorSubject:string;confirmedAt:string;invoiceId:string|null;preview:Preview};
type Details={job:{id:string;status:string;legacyHistorical:boolean};role:string;reports:Report[]};
const blank=():EditLine=>({kind:"part",description:"",quantity:"1",price:""});
const usd=(c:number)=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(c/100);
const panel={padding:"1rem",border:"1px solid var(--border)",background:"var(--surface)",borderRadius:"var(--radius-md)",marginBlock:"1rem"};
function speech(setNotes:React.Dispatch<React.SetStateAction<string>>,setError:(x:string)=>void){
 const w=window as unknown as {SpeechRecognition?:new()=>any;webkitSpeechRecognition?:new()=>any};
 const Recognition=w.SpeechRecognition??w.webkitSpeechRecognition;
 if(!Recognition){setError("Browser dictation is unavailable. Type the notes or use your keyboard’s dictation instead.");return;}
 if(!window.confirm("Your browser may send speech audio to its speech recognition provider. Continue only with permission to use that service for these notes."))return;
 try{
  const r=new Recognition();r.lang="en-US";r.interimResults=false;r.continuous=false;
  r.onresult=(e:any)=>{const text=Array.from(e.results as ArrayLike<any>).map((x:any)=>x[0]?.transcript??"").join(" ");if(text)setNotes(old=>old+(old?"\n":"")+text);};
  r.onerror=()=>setError("Speech recognition failed. You can type the notes.");
  r.start();
 }catch{setError("Microphone unavailable. Type or use keyboard dictation.");}
}
export default function FieldCopilot(){
 const [view,setView]=useState<"field"|"office">("field"),[jobs,setJobs]=useState<Job[]>([]),[jobId,setJobId]=useState(""),[details,setDetails]=useState<Details|null>(null);
 const [notes,setNotes]=useState(""),[lines,setLines]=useState<EditLine[]>([]),[photos,setPhotos]=useState<Photo[]>([]),[confirmed,setConfirmed]=useState(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [submission,setSubmission]=useState(()=>crypto.randomUUID());
 const [approve,setApprove]=useState<Record<string,boolean>>({});
 const api=async(path:string,body?:unknown)=>{
  const resp=await fetch("/api/field-copilot/"+path+"?view="+view,{method:body===undefined?"GET":"POST",headers:{"content-type":"application/json"},body:body===undefined?undefined:JSON.stringify(body),cache:"no-store"});
  const out=await resp.json();if(!resp.ok)throw new Error(out.message??out.error??"Request failed");return out;
 };
 useEffect(()=>{let alive=true;setJobs([]);setJobId("");setDetails(null);setError("");setNotice("");setNotes("");setLines([]);setPhotos([]);setConfirmed(false);setApprove({});
  void api("jobs").then(r=>{if(alive)setJobs(r.items);}).catch(e=>{if(alive)setError(e.message);});return()=>{alive=false;};
 },[view]);
 useEffect(()=>{let alive=true;setDetails(null);setError("");setNotice("");setNotes("");setLines([]);setPhotos([]);setConfirmed(false);setSubmission(crypto.randomUUID());setApprove({});
  if(jobId)void api("jobs/"+jobId).then(r=>{if(alive)setDetails(r);}).catch(e=>{if(alive)setError(e.message);});return()=>{alive=false;};
 },[jobId,view]);
 function changeLine(index:number,patch:Partial<EditLine>){setLines(old=>old.map((l,i)=>i===index?{...l,...patch}:l));setConfirmed(false);}
 async function addPhotos(files:FileList|null){
  if(!files)return;
  const selected=Array.from(files);if(selected.length+photos.length>3){setError("At most 3 photos per report.");return;}
  try{
   const next=await Promise.all(selected.map(async f=>{
    if(!["image/jpeg","image/png","image/webp"].includes(f.type)||f.size>1536*1024)throw new Error("Use JPEG, PNG or WebP photographs under 1.5 MiB each.");
    const data=await new Promise<string>((ok,bad)=>{const r=new FileReader();r.onerror=bad;r.onload=()=>ok(String(r.result).split(",")[1]??"");r.readAsDataURL(f);});
    return {mime:f.type as Photo["mime"],data,caption:""};
   }));setPhotos(old=>[...old,...next]);setConfirmed(false);setError("");
  }catch(e){setError(e instanceof Error?e.message:"Unable to read photo.");}
 }
 function suggestLines(){
  const explicit=notes.split("\n").flatMap(row=>{
   const m=row.match(/^\s*(part|labor):\s*(.+?)\s*\|\s*(\d+(?:\.\d{1,2})?)\s*\|\s*\$?(\d+(?:\.\d{1,2})?)\s*$/i);
   return m?[{kind:m[1]!.toLowerCase() as "part"|"labor",description:m[2]!,quantity:m[3]!,price:m[4]!}]:[];
  });if(!explicit.length){setError("No explicitly priced lines found. Use Part: description | quantity | price or Labor: description | hours | hourly price.");return;}
  setLines(existing=>[...existing,...explicit.filter(row=>!existing.some(l=>JSON.stringify(l)===JSON.stringify(row)))].slice(0,30));setConfirmed(false);setError("");setNotice("Explicit notes copied into the editable billable lines. Review quantities and prices.");
 }
 async function submit(){
  setBusy(true);setError("");setNotice("");
  try{
   const result=await api("jobs/"+jobId+"/reports",{submissionKey:submission,notes,confirmed,lines:lines.map(l=>{if(!/^\d+(?:\.\d{1,2})?$/.test(l.price.trim())||!/^\d+(?:\.\d{1,2})?$/.test(l.quantity.trim()))throw new Error("Enter each quantity and unit price explicitly with at most two decimals (zero price is permitted).");return {kind:l.kind,description:l.description,quantity:Number(l.quantity),unitPriceCents:Math.round(Number(l.price)*100)};}),photos});
   setDetails(await api("jobs/"+jobId));setNotes("");setLines([]);setPhotos([]);setConfirmed(false);setSubmission(crypto.randomUUID());setNotice("Service report confirmed and saved to the job timeline. Invoice preview: "+usd(result.preview.totalCents)+".");
  }catch(e){setError(e instanceof Error?e.message:"Could not save report.");}finally{setBusy(false);}
 }
 async function createDraft(r:Report){setBusy(true);setError("");setNotice("");
  try{const result=await api("jobs/"+jobId+"/reports/"+r.id+"/draft-invoice",{approved:approve[r.id]===true});setDetails(await api("jobs/"+jobId));setApprove({});setNotice("Invoice draft created. No invoice was issued or sent.");}
  catch(e){setError(e instanceof Error?e.message:"Draft creation failed.");}finally{setBusy(false);}
 }
 const total=lines.reduce((n,l)=>n+Math.round(Number(l.quantity)*Math.round(Number(l.price)*100)),0);
 return <main><PageHeader title="Field copilot" lead="Turn technician notes and captioned photos into a confirmed service report and a reviewed invoice draft."/>
 <div style={panel}>
  <label>Workspace <select aria-label="Workspace" className="input" value={view} disabled={busy} onChange={e=>setView(e.target.value as typeof view)}><option value="field">Technician — assigned jobs</option><option value="office">Office — review reports and billing</option></select></label>
  <p className="muted">Local pilot workspace: uses the configured technician or office identity. Server checks tenant membership and job assignment.</p>
  <label>Job <select aria-label="Job" className="input" value={jobId} disabled={busy} onChange={e=>setJobId(e.target.value)}><option value="">Choose a job</option>{jobs.map(j=><option key={j.id} value={j.id}>{j.reference??j.id.slice(0,8)} — {j.customer} — {j.status}</option>)}</select></label>
  {!jobs.length&&<p>No eligible jobs for this workspace.</p>}
 </div>
 {error&&<p role="alert" className="alert alert--error">{error}</p>}{notice&&<p role="status" className="alert">{notice}</p>}
 {details&&<>
 {details.role==="technician"&&!details.job.legacyHistorical&&!(["canceled","cancelled"].includes(details.job.status))&&<section style={panel}><h2>Prepare service report</h2>
 <label>Work performed, findings and next steps<textarea className="input" rows={7} value={notes} onChange={e=>{setNotes(e.target.value);setConfirmed(false);}} placeholder="Describe the observed work. Do not guess." /></label>
 <button type="button" className="btn btn-secondary" onClick={()=>{setConfirmed(false);speech(setNotes,setError);}}>Dictate notes</button>
 <p>Speech dictation uses the browser's speech service only after consent; photos and typed notes stay in this Sinkur installation. Dictated words are not saved until you confirm.</p>
 <h3>Billable parts and labor</h3><p>Enter known quantity and customer unit price. These are proposed billing amounts, not actual costs. Optional exact note format: Part: filter | 2 | 25.00.</p>
 <button className="btn btn-secondary" onClick={suggestLines}>Extract explicit lines from notes</button>
 {lines.map((l,i)=><div key={i} style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(130px,1fr))",gap:".5rem",marginTop:".6rem"}}>
  <label>Type<select className="input" value={l.kind} onChange={e=>changeLine(i,{kind:e.target.value as EditLine["kind"]})}><option value="part">Part</option><option value="labor">Labor</option></select></label>
  <label>Description<input className="input" value={l.description} onChange={e=>changeLine(i,{description:e.target.value})}/></label>
  <label>Quantity / hours<input className="input" type="number" min=".01" max="1000" step=".01" value={l.quantity} onChange={e=>changeLine(i,{quantity:e.target.value})}/></label>
  <label>Unit price (USD)<input className="input" type="number" min="0" step=".01" value={l.price} onChange={e=>changeLine(i,{price:e.target.value})}/></label>
  <button className="btn btn-secondary" onClick={()=>{setLines(old=>old.filter((_,n)=>n!==i));setConfirmed(false);}}>Remove line</button>
 </div>)}
 <button className="btn btn-secondary" disabled={lines.length>=30} onClick={()=>{setLines(old=>[...old,blank()]);setConfirmed(false);}}>Add billable line</button>
 <p><strong>Preview total: {Number.isFinite(total)?usd(total):"Review amounts"}</strong></p>
 <h3>Job photos</h3><p>Attach up to three JPEG/PNG/WebP images, max 1.5 MiB each. Photos are never sent to an image recognition service.</p>
 <input type="file" aria-label="Add job photos" accept="image/jpeg,image/png,image/webp" multiple onChange={e=>{void addPhotos(e.target.files);e.target.value="";}}/>
 {photos.map((p,i)=><div key={i} style={{marginBlock:".6rem"}}><img alt={p.caption||"Photo preview"} src={"data:"+p.mime+";base64,"+p.data} style={{maxWidth:180,maxHeight:160,objectFit:"contain"}}/><label>Caption<input className="input" value={p.caption} onChange={e=>{setPhotos(old=>old.map((x,n)=>n===i?{...x,caption:e.target.value}:x));setConfirmed(false);}}/></label><button className="btn btn-secondary" onClick={()=>{setPhotos(old=>old.filter((_,n)=>n!==i));setConfirmed(false);}}>Remove photo</button></div>)}
 <p><label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> I reviewed and confirm the factual notes, photos, quantities and proposed prices.</label></p>
 <button className="btn btn-primary" disabled={busy||!confirmed||!notes.trim()} onClick={()=>void submit()}>Confirm service report</button>
 </section>}
 <section style={panel}><h2>Confirmed reports</h2>{details.reports.length===0&&<p>No confirmed report yet.</p>}
 {details.reports.map(r=><article key={r.id} style={{...panel,background:"var(--surface-muted)"}}><strong>Report • {new Date(r.confirmedAt).toLocaleString()}</strong><p>Recorded by {r.authorSubject}</p>
  <p style={{whiteSpace:"pre-wrap"}}>{r.notes}</p>{r.photos.map((p,i)=><figure key={i}><img alt={p.caption} src={"data:"+p.mime+";base64,"+p.data} style={{maxWidth:240,maxHeight:200,objectFit:"contain"}}/><figcaption>{p.caption}</figcaption></figure>)}
  <h3>Invoice draft preview</h3><ul>{r.preview.items.map((l,i)=><li key={i}>{l.description} — {usd(l.amountCents)}</li>)}</ul><p><strong>{usd(r.preview.totalCents)}</strong></p>
  {r.invoiceId?<Link href={"/invoices/"+r.invoiceId}>Open native invoice</Link>:details.role!=="technician"&&details.job.status==="completed"&&!details.job.legacyHistorical&&r.preview.totalCents>0?<><label><input type="checkbox" checked={!!approve[r.id]} onChange={e=>setApprove(old=>({...old,[r.id]:e.target.checked}))}/> I approve these exact billable lines for a native invoice draft.</label><br/><button className="btn btn-primary" disabled={busy||!approve[r.id]} onClick={()=>void createDraft(r)}>Create invoice draft</button></>:<p>Office approval is required on a completed, nonhistorical job with a positive invoice preview.</p>}
 </article>)}
 </section></>}
 </main>;
}
