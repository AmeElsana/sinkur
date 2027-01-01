export const quotePage=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Review estimate</title>
<style>body{font:17px/1.5 system-ui;color:#153336;max-width:38rem;margin:auto;padding:5vw;overflow-wrap:anywhere}input,button,textarea{box-sizing:border-box;padding:.75rem;font:inherit;max-width:100%;border:1px solid #789;border-radius:6px}button{background:#10564c;color:white;margin:8px 0}label{display:block;margin:1rem 0}p{white-space:pre-wrap}#total{border-top:1px solid #999;padding-top:1rem;font-size:1.4rem}</style>
<main><h1>Review estimate</h1><section id="gate"><label>Separate PIN <input id="pin" type="password" inputmode="numeric" autocomplete="off"></label><button id="openQuote">Review</button></section>
<section hidden id="details"><div id="summary"></div><p id="total"></p>
<label>Question for the office<br><textarea id="question"></textarea></label><button id="ask">Ask a question</button>
<label>Your full name <input id="signer"></label>
<label><input type="checkbox" id="consent"> I approve the work, terms and total above.</label>
<button id="approve">Approve estimate</button> <button id="decline">Decline estimate</button></section></main><p role="status" id="message"></p>
<script>
const secret=location.hash.slice(1);
history.replaceState(null,"","/quote");
const el=id=>document.getElementById(id);
const money=c=>(c/100).toLocaleString("en-US",{style:"currency",currency:"USD"});
let version,lines,selected=[],totalCents;
async function post(action,body={}){
 el("message").textContent="";
 try{
 const r=await fetch("/quote/"+action,{method:"POST",credentials:"omit",headers:{"Content-Type":"application/json"},body:JSON.stringify({secret,pin:el("pin").value,version,...body})});
 if(r.ok)return await r.json();
 }catch{}
 el("message").textContent="Unable to continue. Check the PIN or contact the office.";
}
function sum(){
 totalCents=lines.reduce((s,l,i)=>s+(l.optional&&!selected.includes(i)?0:l.cents),0);
 el("total").textContent="Total · "+money(totalCents);
 el("consent").checked=false;
}
el("openQuote").onclick=async()=>{
 const data=await post("review");if(!data)return;
 version=data.version;
 const {site,assets,terms,exclusions,deadline}=data.offer;
 lines=data.offer.lines;
 el("gate").hidden=true;el("details").hidden=false;
 const summary=el("summary");
 summary.replaceChildren();
 function add(tag,value){const node=document.createElement(tag);node.textContent=value;summary.append(node);return node;}
 add("h2",site.business+" · Version "+version);
 add("p",[site.recipient,site.contact,site.address,site.unit].filter(Boolean).join(" · "));
 add("p","Assets: "+assets);
 lines.forEach((l,i)=>{
 const row=add(l.optional?"label":"p",(l.optional?"Optional · ":"")+l.description+" · "+l.category+" · "+money(l.cents));
 if(l.optional){
 const box=document.createElement("input");box.type="checkbox";row.prepend(box);
 box.onchange=()=>{selected=box.checked?[...selected,i]:selected.filter(x=>x!==i);sum()};
 }
 });
 add("p","Exclusions: "+exclusions);add("p","Terms: "+terms);add("p","Deadline: "+new Date(deadline).toLocaleString());
 sum();
};
el("ask").onclick=async()=>{if(await post("question",{question:el("question").value}))el("message").textContent="Question recorded. Your estimate remains open."};
async function decide(decision){
 const signer=el("signer").value.trim(),consent=decision==="approved"&&el("consent").checked;
 if(!signer||decision==="approved"&&!consent){el("message").textContent="Enter your name and confirm consent to approve.";return}
 const receipt=await post("decide",{signer,decision,consent,selected,totalCents});
 if(receipt){el("details").hidden=true;el("message").textContent=decision==="approved"?"Approved for "+money(receipt.totalCents)+". Work is not yet scheduled.":"Estimate declined."}
}
el("approve").onclick=()=>decide("approved");el("decline").onclick=()=>decide("declined");
</script></html>`;
