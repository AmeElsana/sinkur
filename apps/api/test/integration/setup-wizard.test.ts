import {describe,it,expect} from "vitest";
const base=process.env.API_URL??"http://127.0.0.1:3001",tenant=process.env.DEV_TENANT_ID;
const root=`${base}/v1/tenants/${tenant}`, route=root+"/email-workspace";
const headers={"content-type":"application/json","x-clerk-user-id":"user_bootstrap_admin","x-role":"dispatcher"};
const post=(action:string,body:unknown)=>fetch(route+"/"+action,{method:"POST",headers,body:JSON.stringify(body)});
describe.runIf(Boolean(tenant&&process.env.RUN_INTEGRATION_TESTS))("setup client import",()=>{
 it("creates CRM clients from reviewed work orders, links repeated contacts, and records timeline",async()=>{
  const unique=Date.now(),name="Setup Test "+unique,email=`client-${unique}@example.invalid`;
  const file=(n:number)=>({name:`order-${n}.txt`,data:Buffer.from(`Work order: WO-${unique}-${n}\nCustomer: ${name}\nCustomer email: ${email}\nStatus: In progress`).toString("base64")});
  const imported=await post("import",{files:[file(1),file(2)]});expect(imported.status).toBe(200);expect(await imported.json()).toMatchObject({added:2});
  const docs=(await (await fetch(route,{headers})).json()).documents.filter((x:{clientEmail:string})=>x.clientEmail===email);expect(docs).toHaveLength(2);
  const clients=docs.map((d:{id:string})=>({documentId:d.id,name,email}));
  const result=await (await post("clients",{clients})).json();expect(result).toMatchObject({created:1,linked:1,errors:[]});
  const repeat=await (await post("clients",{clients})).json();expect(repeat.created).toBe(0);
  const directory=await (await fetch(root+"/customers?q="+encodeURIComponent(name),{headers})).json();expect(directory.items).toHaveLength(1);
  const timeline=await (await fetch(root+"/customers/"+directory.items[0].id+"/timeline",{headers})).json();expect(timeline.items).toEqual(expect.arrayContaining([expect.objectContaining({type:"customer_created"})]));
 });
});
