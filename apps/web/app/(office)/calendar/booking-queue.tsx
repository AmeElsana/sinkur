"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { decide } from "./booking-actions";

type Window = {date:string;start:string;end:string};
type RequestItem = {
  matches:{id:string;name:string;ref:string;type:string}[];
  id:string;status:string;version:number;appointment_version:number;job_id:string|null;zone:string;
  starts_at:string|null;ends_at:string|null;crew:string[];proposed:Window[]|null;
  intake:{name:string;email:string;phone:string;service:string;description:string;windows:Window[];
    address:{street:string;unit:string;city:string;region:string;postalCode:string}};
};
export type Queue = {items:RequestItem[];technicians:{id:string;name:string}[];maySchedule:boolean};
function Request({r,queue}:{r:RequestItem;queue:Queue}) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [result,setResult] = useState<Awaited<ReturnType<typeof decide>>>();
  const x = r.intake, a = x.address;
  const pending = r.status==="pending", booked = r.status==="confirmed";
  const windows = r.proposed ?? x.windows;
  const date = (s:string|null) => s && new Date(s).toLocaleString("en-US",{timeZone:r.zone});
  return <details style={{borderTop:"1px solid #bbb",paddingBlock:12,overflowWrap:"anywhere"}}>
    <summary style={{cursor:"pointer"}}><strong>{x.name}</strong> · {x.service} · {r.proposed?"Change requested":r.status}</summary>
    <p>{x.email} · {x.phone}</p>
    <p>{[a.street,a.unit,a.city,a.region,a.postalCode].filter(Boolean).join(", ")}</p>
    <p>{x.description}</p>
    {booked && <p><strong>Current visit</strong> {date(r.starts_at)} – {date(r.ends_at)} · {r.crew.map(id=>queue.technicians.find(t=>t.id===id)?.name ?? id).join(", ")}</p>}
    <p>{r.proposed?"Proposed change":"Original preferences"} · {r.zone}</p>
    <ul>{windows.map(w=><li key={w.date+w.start}>{w.date} · {w.start} – {w.end}</li>)}</ul>
    {queue.maySchedule && <form onSubmit={e=>{
      e.preventDefault();
      const action = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
      if (!action) return;
      const data = new FormData(e.currentTarget);
      const body = {...Object.fromEntries(data),technicians:data.getAll("tech"),verified:data.has("verified"),
        callbackVerified:data.has("callback"),version:r.version,appointmentVersion:r.appointment_version};
      setResult(undefined);
      start(async()=>{setResult(await decide(r.id,action,body));router.refresh();});
    }}>
      <fieldset disabled={busy} style={{border:0,padding:0,minWidth:0}}>
      {(pending || booked) && <>
        {pending && <label>Matching job
          <select className="input" name="jobId" defaultValue="">
            <option value="">Select an authorized job</option>
            {r.matches.map(j=><option value={j.id} key={j.id}>{j.name} · {j.ref} · {j.type}</option>)}
          </select></label>}
        {pending && !r.matches.length && <p>No eligible job matches this email and exact address. Verify the <a href="/customers" target="_blank">customer and property</a>, then <a href="/jobs" target="_blank">review jobs</a> and refresh.</p>}
        <div className="btn-group" style={{flexWrap:"wrap",marginBlock:12}}>
          <label>Date<input className="input" type="date" name="date" defaultValue={windows[0]?.date}/></label>
          <label>Start<input className="input" type="time" name="from" defaultValue={windows[0]?.start}/></label>
          <label>End<input className="input" type="time" name="until" defaultValue={windows[0]?.end}/></label>
        </div>
        <p>Crew · {queue.technicians.length ? "Select all assigned technicians" : "No dispatchable technicians"}</p>
        {queue.technicians.map(t=><label key={t.id} style={{display:"block"}}><input type="checkbox" name="tech" value={t.id} defaultChecked={r.crew.includes(t.id)}/> {t.name}</label>)}
        <p><label><input type="checkbox" name="verified"/> I verified the customer, address, unit, authorization, priority, skills and travel time.</label></p>
        <button className="btn btn-primary" value={pending?"confirm":r.proposed?"accept-change":"reschedule"}>{pending?"Confirm visit":r.proposed?"Accept change":"Reschedule visit"}</button>
        <p><label>Reason for declining or canceling<input className="input" name="reason" maxLength={500}/></label></p>
        {pending && <button className="btn btn-secondary" value="decline">Decline request</button>}
        {r.proposed && <button className="btn btn-secondary" value="decline-change">Keep original visit</button>}
        {booked && <>
          <button className="btn btn-secondary" value="cancel">Cancel visit and release crew</button>
          <p><label><input type="checkbox" name="callback"/> I verified the recipient by calling an independently confirmed number.</label></p>
          <button className="btn btn-secondary" value="issue-access">Create visit link</button>
          <button className="btn btn-secondary" value="revoke-access">Revoke visit link</button>
        </>}
      </>}
      {!pending && <p><button className="btn btn-secondary" value="delivery-preview">Preview email</button>
        <button className="btn btn-secondary" value="retry-delivery">Retry preview{booked?" and replace link":""}</button></p>}
      </fieldset>
    </form>}
    <div role="status">{result?.message}</div>
    {result?.link && <input aria-label="Confirmed visit link" className="input" readOnly value={result.link} onFocus={e=>e.target.select()}/>}
    {result?.notices?.map((n,i)=><p key={i}>{n.recipient} · Pending delivery · {n.attempts} retries<br/>{n.body}</p>)}
  </details>;
}

export function BookingQueue({queue,offset}:{queue:Queue;offset:number}) {
  return <section className="panel" aria-label="Booking requests">
    <h2 className="panel-title">Booking requests</h2>
    {!queue.items.length && <p>No requests on this page.</p>}
    {queue.items.map(r=><Request key={r.id} r={r} queue={queue}/>)}
    {offset>0 && <a href={"?requests="+(offset-25)}>Previous requests </a>}
    {queue.items.length===25 && <a href={"?requests="+(offset+25)}>More requests</a>}
  </section>;
}
