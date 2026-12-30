import {describe,it,expect} from "vitest";
const tenant=process.env.DEV_TENANT_ID,base=process.env.API_URL??"http://127.0.0.1:3001",root=`${base}/v1/tenants/${tenant}/mailbox-analysis`;
const headers={"content-type":"application/json","x-clerk-user-id":"user_bootstrap_admin","x-role":"admin"};
const post=(path:string,body:unknown,h=headers)=>fetch(root+"/"+path,{method:"POST",headers:h,body:JSON.stringify(body)});
describe.runIf(Boolean(tenant&&process.env.RUN_INTEGRATION_TESTS))("mailbox intelligence",()=>{
 it("imports sent/incoming thread history, deduplicates, infers progress, and publishes a verified native job",async()=>{
 const tag=Date.now(),account=`office-${tag}@company.example`,email=`client-${tag}@outside.example`;
 const make=(id:string,from:string,to:string,subject:string,date:string,body:string,references="")=>({name:id+".eml",data:Buffer.from([`From: ${from}`,`To: ${to}`,`Subject: ${subject}`,`Date: ${date}`,`Message-ID: <${id}-${tag}@company.example>`,...(references?[`References: <${references}-${tag}@company.example>`]:[]),"Content-Type: text/plain; charset=utf-8","",body].join("\r\n")).toString("base64")});
 const files=[make("request",`Customer <${email}>`,account,"Broken bathroom valve","Mon, 03 Feb 2025 09:00:00 -0500","Please send a plumber to repair the bathroom valve."),make("scheduled",account,email,"Re: Broken bathroom valve","Tue, 04 Feb 2025 09:00:00 -0500","We will be there tomorrow.","request"),make("done",account,email,"Re: Broken bathroom valve","Wed, 05 Feb 2025 09:00:00 -0500","We completed the repair and the valve is fixed.","request")];
 const first=await post("import",{account,files});expect(first.status).toBe(200);expect(await first.json()).toMatchObject({added:3,duplicates:0});
 expect(await (await post("import",{account,files})).json()).toMatchObject({added:0,duplicates:3});
 const list=await (await fetch(root+"?account="+encodeURIComponent(account),{headers})).json();expect(list.messageCount).toBe(3);expect(list.candidates).toHaveLength(1);const c=list.candidates[0];expect(c).toMatchObject({status:"completed",customer:{email},orderRef:null,messageCount:3});
 const body={account,key:c.key,customerName:"Customer",customerEmail:email,status:"completed",description:"Bathroom valve repair",serviceDate:"2025-02-05"};
 const result=await post("publish",body);expect(result.status).toBe(201);const job=await result.json();
 const record=await (await fetch(`${base}/v1/tenants/${tenant}/jobs/${job.id}`,{headers})).json();expect(record).toMatchObject({status:"completed",legacyHistorical:true,legacyWorkOrderRef:c.localRef});
 expect(await (await post("publish",body)).json()).toMatchObject({id:job.id,created:false});
 const updated=await (await fetch(root+"?account="+encodeURIComponent(account),{headers})).json();expect(updated.candidates[0].publishedJobId).toBe(job.id);
 expect((await fetch(root+"?account="+encodeURIComponent(account),{headers:{...headers,"x-clerk-user-id":"tech_pilot_1","x-role":"admin"}})).status).toBe(403);
 });
});
