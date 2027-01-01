"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

type Invoice = {id:string; number:string; balance:number; owner:string; customer:string};
type Receipt = {id:string; received:string; source:string; reference:string; amount:number; memo:string;
  state:string; payer:string; method:string; reason:string; evidence:string; posted_by:string; posted_at:string;
  allocations:{id:string;number:string;cents:number}[]};
export type Workspace = {admin:boolean; instructions:string; invoices:Invoice[]; receipts:Receipt[];
  advice:{id:string; sender:string; subject:string; invoiceIds:string[]}[]};
const usd=(cents:number)=>(cents/100).toLocaleString("en-US",{style:"currency",currency:"USD"});
const cents=(value:string)=>/^\d+(\.\d{1,2})?$/.test(value)?Math.round(Number(value)*100):0;
const dollars=(n:number)=>(n/100).toFixed(2);

export function Receipts({data,initialInvoice}:{data:Workspace;initialInvoice?:string}) {
  const router=useRouter();
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [deposit,setDeposit]=useState<Receipt>();
  const [amount,setAmount]=useState("");
  const [evidence,setEvidence]=useState("");
  const [search,setSearch]=useState(data.invoices.find(i=>i.id===initialInvoice)?.number??"");
  const [parts,setParts]=useState<Record<string,string>>({});
  const [revision,setRevision]=useState(0);
  const [verified,setVerified]=useState(false);
  const pending=data.receipts.filter(r=>r.state==="pending");
  const history=data.receipts.filter(r=>r.state!=="pending");
  const allocations=Object.entries(parts).filter(([,v])=>v!=="").map(([invoiceId,v])=>({invoiceId,cents:cents(v)}));
  const remaining=cents(amount)-allocations.reduce((s,a)=>s+a.cents,0);
  const advice=data.advice.find(m=>m.id===evidence);
  const matches=(i:Invoice)=>advice?.invoiceIds.includes(i.id) ||
    (deposit && deposit.memo.toLowerCase().split(/[\s,;:#]+/).includes(i.number.toLowerCase()));
  const suggested=data.invoices.filter(i=>matches(i));
  const exactGroup=suggested.length>0 && new Set(suggested.map(i=>i.owner)).size===1 &&
    new Set(suggested.map(i=>i.number.toLowerCase())).size===suggested.length &&
    suggested.every(i=>i.balance>0) && suggested.reduce((sum,i)=>sum+i.balance,0)===cents(amount);
  const invoices=data.invoices.filter(i=>parts[i.id]||[i.customer,i.number].join(" ").toLowerCase().includes(search.toLowerCase()))
    .sort((a,b)=>Number(Boolean(matches(b)))*2+Number(b.balance===cents(amount))-Number(Boolean(matches(a)))*2-Number(a.balance===cents(amount)));
  function choose(row?:Receipt){
    setDeposit(row);setAmount(row?dollars(row.amount):"");setSearch("");setEvidence("");
    setParts({});setVerified(false);setRevision(v=>v+1);
  }
  async function send(action:string,body:object){
    setMessage("");setBusy(true);
    try{
      const response=await fetch("/api/ops/receipts/"+action,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)});
      const result=await response.json();
      if(!response.ok){setMessage(result.message??result.error??"Review the information and try again.");return;}
      if(action==="post")choose();
      setMessage(action==="import"?`${result.imported} pending · ${result.duplicates} duplicate references · ${result.skipped} non-credit rows`:
        action==="post"?"Receipt posted.":action==="reverse"?"Receipt reversed.":"Instructions saved.");
      router.refresh();
    }catch{setMessage("Could not confirm the result. Reload the ledger before trying again.");}
    finally{setBusy(false);}
  }
  return <div className="receipt-work">
    <style>{`.receipt-work{max-width:1080px;display:grid;gap:20px}.receipt-work form,.receipt-work fieldset{display:grid;gap:14px;min-width:0;border:0;padding:0;margin:0}.receipt-work label{display:grid;gap:5px}.receipt-work input:not([type=checkbox]),.receipt-work select,.receipt-work textarea{width:100%;min-width:0;padding:9px;border:1px solid #aab9bb;border-radius:6px;box-sizing:border-box;font:inherit}.receipt-work .fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(200px,100%),1fr));gap:12px}.receipt-work .row{display:flex;align-items:center;gap:12px;flex-wrap:wrap;padding:12px 0;border-bottom:1px solid #cad4d5;overflow-wrap:anywhere}.receipt-work .row span:first-child{flex:1;min-width:140px}.receipt-work .scroll{max-height:340px;overflow:auto}.receipt-work summary{cursor:pointer;font-weight:600;padding:10px 0}.receipt-work .panel{padding:20px;min-width:0}.receipt-work [role=status]:not(:empty){position:sticky;top:8px;z-index:2;background:#e6f4ee;color:#173f36;padding:14px;border-radius:6px}`}</style>
    <div role="status">{message}</div>
    {data.admin&&<details className="panel"><summary>Payment instructions on invoices</summary>
      <form onSubmit={e=>{e.preventDefault();void send("instructions",Object.fromEntries(new FormData(e.currentTarget)));}}>
        <label>Public ACH, wire and check instructions
          <textarea name="instructions" defaultValue={data.instructions} rows={3} maxLength={1000} placeholder="For ACH or wire instructions, call our office. Make checks payable to…"/>
        </label>
        <small>Printed on open invoices. Share account and routing numbers through a separate verified channel.</small>
        <button disabled={busy} className="btn btn-secondary">Save instructions</button>
      </form>
    </details>}
    <section className="panel">
      <h2>Bank deposits · {pending.length} pending</h2>
      <form onSubmit={async e=>{
        e.preventDefault();const form=new FormData(e.currentTarget);const file=form.get("statement") as File;
        if(file.size>1000000){setMessage("Choose a file under 1 MB.");return;}
        await send("import",{source:form.get("source"),file:await file.text()});
      }}>
        <div className="fields">
          <label>Account alias<input required name="source" placeholder="Operating account"/></label>
          <label>Posted USD transactions<input required type="file" accept=".csv,.ofx,.qfx" name="statement"/></label>
        </div>
        <small>OFX, QFX or CSV with Date, Amount, Reference and optional Description. Use unique bank references. Imports wait for review.</small>
        <button disabled={busy} className="btn btn-secondary">Import statement</button>
      </form>
      <div className="scroll">{pending.map(r=><div className="row" key={r.id}>
        <span>{r.received} · {r.source} · {r.reference}<br/>{r.memo}</span><strong>{usd(r.amount)}</strong>
        <button type="button" className="btn btn-secondary" onClick={()=>choose(r)}>Review {r.reference}</button>
      </div>)}</div>
    </section>
    <section className="panel">
      <h2>{deposit?"Allocate "+deposit.reference:"Record a payment"}</h2>
      {deposit&&<p>{deposit.received} · {deposit.source} · {deposit.memo} <button className="btn btn-secondary" onClick={()=>choose()}>Switch to manual entry</button></p>}
      <form key={revision} onSubmit={e=>{
        e.preventDefault();
        void send("post",{...Object.fromEntries(new FormData(e.currentTarget)),id:deposit?.id,amount:cents(amount),verified,evidence,allocations});
      }}>
        <fieldset disabled={busy}>
          <div className="fields" onChange={()=>setVerified(false)}>
            <label>Method<select name="method"><option value="ach">ACH</option><option value="wire">Wire</option><option value="check">Check</option>{!deposit&&<option value="cash">Cash</option>}</select></label>
            <label>Payer<input required name="payer" maxLength={150}/></label>
            <label>Received (USD)<input required readOnly={!!deposit} value={amount} onChange={e=>setAmount(e.target.value)} type="number" min=".01" step=".01"/></label>
            {!deposit&&<>
              <label>Transaction date<input required name="received" type="date"/></label>
              <label>Unique reference<input required name="reference" maxLength={150}/></label>
              <label>Bank alias or cash location<input required name="source" maxLength={150}/></label>
            </>}
          </div>
          <label>Remittance email
            <select value={evidence} onChange={e=>{setEvidence(e.target.value);setVerified(false);setSearch("");}}>
              <option value="">No email attached</option>
              {data.advice.map(m=><option key={m.id} value={m.id}>{m.sender} · {m.subject} · {m.invoiceIds.length} matches</option>)}
            </select>
          </label>
          {exactGroup&&<button type="button" className="btn btn-secondary" onClick={()=>{
            setParts(Object.fromEntries(suggested.map(i=>[i.id,dollars(i.balance)])));
            setVerified(false);
          }}>Allocate {usd(cents(amount))} across {suggested.length} matching invoices</button>}
          <label>Find open invoices<input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Customer or invoice number"/></label>
          <div className="scroll">{!invoices.length&&<p>No matching open USD invoices.</p>}
          {invoices.map(i=><div className="row" key={i.id}>
            <span><Link href={"/invoices/"+i.id}>{i.number}</Link> · {i.customer}<br/>{matches(i)?"Reference match":i.balance===cents(amount)?"Amount match":""}</span>
            <span>{usd(i.balance)} due</span>
            <button type="button" className="btn btn-secondary" onClick={()=>{setVerified(false);setParts({...parts,[i.id]:dollars(i.balance)});}}>Use balance</button>
            <input style={{width:120}} aria-label={"Allocate "+i.number} placeholder="0.00" type="number" min=".01" step=".01" max={dollars(i.balance)} value={parts[i.id]??""} onChange={e=>{setParts({...parts,[i.id]:e.target.value});setVerified(false);}}/>
          </div>)}</div>
          <strong>{usd(remaining)} unallocated · {allocations.length} invoices</strong>
          <div><label style={{display:"block"}}><input type="checkbox" checked={verified} onChange={e=>setVerified(e.target.checked)}/> I verified the cash or cleared deposit and each allocation against the original records.</label></div>
          <button className="btn btn-primary" disabled={!verified||remaining!==0||!allocations.length}>Post receipt</button>
        </fieldset>
      </form>
    </section>
    <section className="panel"><h2>Receipt history</h2>
      {history.length===0&&<p>No posted receipts yet.</p>}
      {history.map(r=><details key={r.id}>
        <summary>{r.received} · {r.reference} · {r.payer} · {usd(r.amount)} · {r.state}</summary>
        <p>{r.method.toUpperCase()} · {r.source} · Recorded by {r.posted_by} {r.evidence&&"· Remittance attached"}</p>
        {r.allocations?.map(a=><p key={a.id}><Link href={"/invoices/"+a.id}>{a.number}</Link> · {usd(a.cents)}</p>)}
        {r.reason&&<p>Reversal reason · {r.reason}</p>}
        {data.admin&&r.state==="posted"&&<form onSubmit={e=>{e.preventDefault();if(window.confirm("Reverse every allocation on this receipt?"))void send("reverse",{id:r.id,reason:new FormData(e.currentTarget).get("reason")});}}>
          <label>Reason for reversal<input required name="reason" maxLength={500}/></label><button className="btn btn-secondary" disabled={busy}>Reverse receipt</button>
        </form>}
      </details>)}
    </section>
  </div>;
}
