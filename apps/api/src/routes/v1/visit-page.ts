// Standalone document so the office session, navigation and analytics stay out of the visit flow.
export function visitPage(nonce: string, zone: string) {
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Visit invitation</title>
<script nonce="${nonce}">
(() => {
  const booked = location.hash.startsWith("#booking=");
  const secret = location.hash.slice(booked ? 9 : 1);
  history.replaceState(null, "", "/visit");
  window.addEventListener("hashchange", () => { if (location.hash) location.reload(); });
  document.addEventListener("DOMContentLoaded", () => {
    const name = document.querySelector("header");
    const title = document.querySelector("h1");
    const message = document.querySelector("p");
    const expiry = document.querySelector("footer");
    const retry = document.querySelector("button");
    const form = document.querySelector("form");
    const save = form.querySelector("button");
    const calendar = document.querySelector("#calendar");
    const error = document.querySelector("#error");
    let version;
    const post = (path, data={}) => fetch("/visit/"+path, {
      method:"POST", credentials:"omit", cache:"no-store", redirect:"error",
      headers:{"Content-Type":"application/json"},body:JSON.stringify({...data,secret}),signal:AbortSignal.timeout(12000)
    });
    calendar.onclick = async () => {
      try {
        const res = await post("calendar");
        if (!res.ok) throw new Error();
        const link = document.createElement("a");
        link.download = "visit.ics";
        link.href = URL.createObjectURL(await res.blob());
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href),3000);
      } catch { error.textContent = "Couldn’t download. Check your link and connection."; }
    };
    form.onsubmit = async e => {
      e.preventDefault();
      save.disabled = true;
      error.textContent = "";
      const values = Object.fromEntries(new FormData(form));
      const {street,unit,city,region,postalCode,date,start,end,date2,start2,end2,...contact} = values;
      const windows = [{date,start,end}];
      if (date2 || start2 || end2) windows.push({date:date2,start:start2,end:end2});
      try {
        const res = await post(booked?"changes":"requests",{...contact,address:{street,unit,city,region,postalCode},windows,version});
        if (!res.ok) {
          error.textContent = res.status===404 ? "This link is unavailable or already used. Contact the office." :
            res.status===413 ? "Please shorten your description." : (await res.json()).message || "Check your entries and try again.";
          return;
        }
        form.reset();
        form.hidden = true;
        title.textContent = booked ? "Change requested" : "Request received";
        message.textContent = booked ? "Your original visit stays booked until the office confirms a change." : "Pending office confirmation. No time has been reserved yet.";
        expiry.textContent = "";
        window.scrollTo(0,0);
      } catch { error.textContent = "Couldn’t verify submission. Retry with the same details."; }
      finally { save.disabled = false; }
    };
    async function check() {
      retry.hidden = true;
      title.textContent = "Checking invitation…";
      message.textContent = "";
      try {
        const response = await post(booked?"details":"resolve");
        if (response.status === 404) {
          title.textContent = "Invitation unavailable";
          message.textContent = "Ask the office for a new link.";
          return;
        }
        if (!response.ok) throw new Error();
        const data = await response.json();
        name.textContent = data.businessName;
        form.hidden = false;
        if (booked) {
          version = data.version;
          document.querySelector("#contact").remove();
          document.querySelector("#zone").textContent = data.zone;
          calendar.hidden = false;
          title.textContent = "Visit confirmed";
          const when = value => new Date(value).toLocaleString(undefined,{timeZone:data.zone,dateStyle:"medium",timeStyle:"short"});
          message.textContent = when(data.start)+" – "+when(data.end)+" ("+data.zone+"). Your original visit stays booked until a change is confirmed.";
          save.textContent = "Request a change";
        } else {
          title.textContent = "Request a visit";
          message.textContent = "Choose a preferred time. The office must confirm your visit. Local preview only — use fictional details.";
          expiry.textContent = "Link expires " + new Date(data.expiresAt).toLocaleString();
        }
      } catch {
        title.textContent = "Couldn’t check your link";
        message.textContent = "Check your connection and try again.";
        retry.hidden = false;
      }
    }
    retry.onclick = check;
    check();
  });
})();
</script>
<style nonce="${nonce}">
body{margin:0;font:1rem/1.55 system-ui,sans-serif;color:#171717}
main{max-width:30rem;margin:auto;padding:clamp(24px,7vw,48px);overflow-wrap:anywhere}
header{font-weight:650;border-bottom:1px solid #ddd;padding-bottom:1.3rem}
svg{margin-top:3rem}h1{font-size:2rem;line-height:1.15;letter-spacing:-.035em;margin:1rem 0}
p{color:#404040;font-size:1.1rem}footer{margin-top:2rem;font-size:.94rem;color:#555}
button{background:#171717;color:white;border:none;padding:14px 24px;border-radius:10px;font:inherit;width:100%}
label{display:block;font-weight:550;margin:14px 0}
input,textarea,select{display:block;box-sizing:border-box;font:inherit;font-weight:400;width:100%;min-width:0;padding:10px;border:1px solid #aaa;border-radius:7px;background:white;color:#181818;margin-top:5px}
fieldset{border:none;padding:0;margin:24px 0;min-width:0}
legend,summary{font-size:1.1rem;font-weight:650;cursor:pointer}
.times{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
#error{color:#922;font-weight:600}button:disabled{opacity:.55}
</style></head>
<body><main><header>Visit invitation</header>
<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 2v6m10-6v6M3 11h18M7 15h4"/></svg>
<section role="status"><h1>Checking invitation…</h1><p></p></section>
<button hidden>Try again</button><button hidden id="calendar">Add to calendar</button>
<form hidden method="post">
<fieldset id="contact"><legend>Contact and service address</legend>
${[["name","Full name"],["email","Email"],["phone","Phone"],["street","Street address"],["unit","Unit (optional)"],["city","City"],["region","State or region"],["postalCode","Postal code"]].map(([key,label])=>`<label>${label}<input name="${key}" type="${key==="email"?"email":key==="phone"?"tel":"text"}" maxlength="${key==="email"?254:key==="unit"?50:120}" ${key==="unit"?"":"required"}></label>`).join("")}
<label>Service<select name="service" required><option value="">Select a service</option><option>Painting</option><option>Plumbing</option><option>Electrical</option><option>Heating and cooling</option><option>Other</option></select></label>
<label>Describe the work<textarea name="description" rows="3" maxlength="1500" required></textarea></label></fieldset>
<fieldset><legend>Preferred time</legend>Times in <span id="zone">${zone}</span>
${["","2"].map(n=>`<div><label>${n?"Alternative date (optional)":"Preferred date"}<input type="date" name="date${n}" ${n?"":"required"}></label>
<div class="times"><label>From<input type="time" name="start${n}" ${n?"":"required"}></label><label>Until<input type="time" name="end${n}" ${n?"":"required"}></label></div></div>`).join("")}
</fieldset><button type="submit">Send request</button></form>
<p id="error" role="alert"></p><footer></footer>
<noscript>Turn on JavaScript and reopen your invitation.</noscript></main></body></html>`;
}
