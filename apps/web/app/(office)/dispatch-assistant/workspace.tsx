"use client";
import {useState,useTransition} from "react";
import {useRouter} from "next/navigation";
import Link from "next/link";
type Profile={technicianClerkUserId:string;displayName:string;skills:string[];serviceCities:string[];servicePostals:string[];dispatchable:boolean};
type Requirement={requiredSkills:string[];urgency:string;durationMinutes:number|null};
type Job={id:string;status:string;customerName:string;reference:string|null;description:string|null;property:{city:string;postal:string;state:string;line1:string}|null;requirement:Requirement|null};
type Ranked={technicianClerkUserId:string;displayName:string;score:number;eligible:boolean;reasons:string[];unknown:string[];conflicts:number;urgency:string};
export type DispatchData={technicians:string[];profiles:Profile[];jobs:Job[];canCreateLocalTech?:boolean};
const csv=(value:FormDataEntryValue|null)=>String(value??"").split(",").map(s=>s.trim()).filter(Boolean);
const styles={padding:"1rem",margin:"1rem 0",border:"1px solid var(--border, #ddd)",borderRadius:"12px"};
const jobName=(j:Job)=>j.reference??j.id.slice(0,8);
async function post<T>(action:string,body:object):Promise<T>{
 const r=await fetch("/api/dispatch-assistant/"+action,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)});
 const out=await r.json();
 if(!r.ok)throw new Error(String(out.error??"request failed").replaceAll("_"," "));
 return out as T;
}
export function DispatchWorkspace({data}:{data:DispatchData}){
 const router=useRouter();
 const [technician,setTechnician]=useState(data.technicians[0]??"");
 const [jobId,setJobId]=useState(data.jobs[0]?.id??"");
 const [visit,setVisit]=useState("");
 const [results,setResults]=useState<{jobId:string;scheduledAt:string;durationMinutes:number;ranked:Ranked[]}|null>(null);
 const [selected,setSelected]=useState("");
 const [confirmation,setConfirmation]=useState(false);
 const [ack,setAck]=useState(false);
 const [error,setError]=useState("");
 const [message,setMessage]=useState("");
 const [pending,start]=useTransition();
 const profile=data.profiles.find(p=>p.technicianClerkUserId===technician);
 const job=data.jobs.find(j=>j.id===jobId);
 const chosen=results?.ranked.find(r=>r.technicianClerkUserId===selected);
 function invalidate(){setResults(null);setSelected("");setConfirmation(false);setAck(false);}
 function run(fn:()=>Promise<void>){setError("");setMessage("");start(async()=>{try{await fn();}catch(e){setError(e instanceof Error?e.message:"Request failed");}});}
 return <div>
 <p>Recommendations use configured data and known assignments only. They do not infer traffic, travel time, technician location, or guaranteed availability. Record visit duration for meaningful overlap checks.</p>
 {error&&<p role="alert" className="alert alert--error">{error}</p>}
 {message&&<p role="status" className="alert alert--muted">{message}</p>}
 <section style={styles}>
  <h2>1. Technician profiles</h2>
  {data.canCreateLocalTech&&<form onSubmit={e=>{e.preventDefault();const form=e.currentTarget,f=new FormData(form);run(async()=>{const added=await post<Profile>("technicians",{displayName:String(f.get("rosterName")).trim(),confirmed:f.get("rosterConfirm")==="on"});invalidate();setTechnician(added.technicianClerkUserId);setMessage("Technician added to local dispatch roster.");form.reset();router.refresh();});}} style={{display:"grid",gap:10,marginBottom:15}}>
  <p>Add an actual team member to the local roster. This does not create an external login account.</p>
  <label>New technician name <input name="rosterName" required maxLength={180}/></label>
  <label><input name="rosterConfirm" type="checkbox" required/> Confirm this person works in this business.</label>
  <div><button className="btn" disabled={pending}>Add local technician</button></div>
  </form>}

  {data.technicians.length===0?<p>No active technicians in this tenant. Add staff through your tenant setup first.</p>:<>
  <label>Technician <select value={technician} onChange={e=>{setTechnician(e.target.value);invalidate();}}>{data.technicians.map(t=><option key={t} value={t}>{data.profiles.find(p=>p.technicianClerkUserId===t)?.displayName??t}</option>)}</select></label>
  <form key={technician+":"+(profile?JSON.stringify(profile):"new")} onSubmit={e=>{
    e.preventDefault();const f=new FormData(e.currentTarget);
    run(async()=>{await post("profile",{technicianClerkUserId:technician,displayName:String(f.get("name")).trim(),skills:csv(f.get("skills")),serviceCities:csv(f.get("cities")),servicePostals:csv(f.get("postals")),dispatchable:f.get("available")==="on"});invalidate();setMessage("Technician profile saved.");router.refresh();});
  }} style={{display:"grid",gap:10,marginTop:10}}>
   <label>Display name <input name="name" required maxLength={180} defaultValue={profile?.displayName??technician}/></label>
   <label>Skills (comma-separated) <input name="skills" defaultValue={profile?.skills.join(", ")??""} placeholder="HVAC, electrical, plumbing"/></label>
   <label>Service cities (comma-separated) <input name="cities" defaultValue={profile?.serviceCities.join(", ")??""}/></label>
   <label>Service postal codes (comma-separated) <input name="postals" defaultValue={profile?.servicePostals.join(", ")??""}/></label>
   <label><input name="available" type="checkbox" defaultChecked={profile?.dispatchable??true}/> Include in dispatch recommendations</label>
   <div><button className="btn" disabled={pending} type="submit">Save technician profile</button></div>
  </form></>}
 </section>
 <section style={styles}>
 <h2>2. Job requirements</h2>
 {!data.jobs.length?<p>No jobs currently eligible to schedule. <Link href="/queue">Open dispatch queue</Link>.</p>:<>
 <label>Job <select value={jobId} onChange={e=>{setJobId(e.target.value);invalidate();}}>{data.jobs.map(j=><option key={j.id} value={j.id}>{jobName(j)} · {j.customerName} · {j.status.replaceAll("_"," ")}</option>)}</select></label>
 {job&&<><p>{job.description??""} {job.property?`${job.property.line1}, ${job.property.city}, ${job.property.state} ${job.property.postal}`:"Property location not recorded."} <Link href={"/jobs/"+job.id}>Open job</Link></p>
 <form key={job.id+":"+(job.requirement?JSON.stringify(job.requirement):"new")} onSubmit={e=>{
  e.preventDefault();const f=new FormData(e.currentTarget);const minutes=String(f.get("duration")??"");
  run(async()=>{await post("requirements",{jobId,requiredSkills:csv(f.get("skills")),urgency:String(f.get("urgency")),durationMinutes:minutes?Number(minutes):null});invalidate();setMessage("Job requirements saved.");router.refresh();});
 }} style={{display:"grid",gap:10}}>
  <label>Required skills (comma-separated) <input name="skills" defaultValue={job.requirement?.requiredSkills.join(", ")??""}/></label>
  <label>Urgency <select name="urgency" defaultValue={job.requirement?.urgency??"normal"}><option value="normal">Normal</option><option value="priority">Priority</option><option value="urgent">Urgent – weight availability more heavily</option></select></label>
  <label>Expected visit duration (minutes) <input name="duration" type="number" min={15} max={1440} step={1} defaultValue={job.requirement?.durationMinutes??""}/></label>
  <div><button type="submit" className="btn" disabled={pending}>Save job requirements</button></div>
 </form></>}</>}
 </section>
 <section style={styles}>
 <h2>3. Rank technicians</h2>
 <form onSubmit={e=>{e.preventDefault();invalidate();run(async()=>{const result=await post<{scheduledAt:string;durationMinutes:number;ranked:Ranked[]}>("recommend",{jobId,scheduledAt:new Date(visit).toISOString()});setResults({...result,jobId});});}} style={{display:"grid",gap:10}}>
 <label>Proposed local visit start <input type="datetime-local" required value={visit} onChange={e=>{setVisit(e.target.value);invalidate();}}/></label>
 <div><button className="btn btn-primary" disabled={pending||!job||!visit||!job.requirement?.durationMinutes} type="submit">Rank technicians</button></div>
 {!job?.requirement?.durationMinutes&&<small>Save an expected visit duration first.</small>}
 </form>
 {results&&<div style={{marginTop:15}}><p>Proposed start: {new Date(results.scheduledAt).toLocaleString()} · {results.durationMinutes} minutes.</p>
 {!results.ranked.length?<p>No tenant technicians available for comparison.</p>:results.ranked.map((r,i)=><article key={r.technicianClerkUserId} style={styles}><h3>{i+1}. {r.displayName} · {r.score} points</h3><p>{r.eligible?"Candidate (subject to dispatcher verification)":"Not selectable: known conflict or unavailable profile"}</p><ul>{r.reasons.map(s=><li key={s}>{s}</li>)}</ul>{r.unknown.length>0&&<><strong>Review unknowns</strong><ul>{r.unknown.map(s=><li key={s}>{s}</li>)}</ul></>}<button className="btn" disabled={!r.eligible||pending} onClick={()=>{setSelected(r.technicianClerkUserId);setConfirmation(false);setAck(false);}}>Select {r.displayName}</button></article>)}
 {chosen&&<form onSubmit={e=>{e.preventDefault();run(async()=>{await post("confirm",{jobId:results.jobId,scheduledAt:results.scheduledAt,technicianClerkUserId:chosen.technicianClerkUserId,confirmed:confirmation,acknowledgedUnknown:ack});invalidate();setMessage("Visit scheduled using the job's native dispatch transition.");router.refresh();});}} style={styles}>
 <h3>Confirm assignment to {chosen.displayName}</h3>
 <p>No assignment changes until you submit. This will replace the job’s active assignment if the native job lifecycle permits it.</p>
 {chosen.unknown.length>0&&<p><label><input type="checkbox" checked={ack} onChange={e=>setAck(e.target.checked)}/> I verified the unknown skills, territory and availability details outside the recorded data.</label></p>}
 <p><label><input type="checkbox" checked={confirmation} onChange={e=>setConfirmation(e.target.checked)}/> I confirm this technician and visit time.</label></p>
 <button type="submit" className="btn btn-primary" disabled={pending||!confirmation||(chosen.unknown.length>0&&!ack)}>Confirm and schedule visit</button>
 </form>}
 </div>}
 </section>
 </div>;
}
