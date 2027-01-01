import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expect, it, vi } from "vitest";
import Fastify from "fastify";
import { createDb } from "@sinkur/db";
import { registerTenantAuth } from "../../src/plugins/tenant-auth.js";
import { createSession, localSubject } from "../../src/lib/local-auth.js";
import { registerEstimateRoutes } from "../../src/routes/v1/estimates.js";

it.runIf(process.env.RUN_ESTIMATE_TESTS==="1")("locks concurrent approvals and preserves the exact offer",async()=>{
  if (!process.env.DATABASE_URL) loadEnvFile("../../.env");
  const url = new URL(process.env.DATABASE_URL!);
  if (!["127.0.0.1","localhost"].includes(url.hostname)) throw new Error("Local tests only");
  const schema = "estimate_test_"+randomUUID().replaceAll("-","");
  url.searchParams.set("search_path",schema);
  const db = createDb(url.href), q = db.$client;
  const app = Fastify();
  const t="11111111-1111-4111-8111-111111111111";
  const root="/v1/tenants/"+t, api=root+"/estimates";
  vi.stubEnv("SINKUR_VISIT_PREVIEW","1");vi.stubEnv("SINKUR_LAN","0");vi.stubEnv("API_HOST","127.0.0.1");
  vi.stubEnv("SINKUR_AUTH_MODE","local");vi.stubEnv("SINKUR_TIME_ZONE","UTC");
  let created=false;
  try {
    await q.unsafe("create schema "+schema);
    created=true;
    expect((await q`select current_schema() as s`)[0]?.s).toBe(schema);
    const dir="../../packages/db/migrations";
    for(const f of readdirSync(dir).filter(n=>n.endsWith(".sql")).sort()){
      await q.unsafe(readFileSync(dir+"/"+f,"utf8").replaceAll('"public".','"'+schema+'".'));
    }
    await q`insert into tenants(id,slug,name) values(${t},'demo','Demo Painters')`;
    const tokens = new Map<string,string>();
    for (const role of ["office","tech","other"]) {
      const [u] = await q`insert into local_users(tenant_id,email,display_name,password_hash,role_preset)
        values(${t},${role+"@example.test"},${role},'unused',${role==="office"?"dispatcher":"technician"}) returning id`;
      await q`insert into staff_memberships(tenant_id,clerk_user_id,role)
        values(${t},${localSubject(u!.id)},${role==="office"?"dispatcher":"technician"})`;
      tokens.set(role,(await createSession(db,t,u!.id,undefined)).token);
    }
    const [customer]=await q`insert into customers(tenant_id,name,email) values(${t},'Demo Home','home@example.test') returning id`;
    const [p]=await q`insert into properties(tenant_id,customer_id,line1,city,state,postal)
      values(${t},${customer!.id},'1 Demo St','Sample','NY','12345') returning id`;
    app.addHook("onRequest",async req=>{
      const token=tokens.get(String(req.headers["x-clerk-user-id"]));
      if(token) req.headers["x-sinkur-session"]=token;
    });
    await registerTenantAuth(app,db);
    await registerEstimateRoutes(app,db);
    const call=(url:string,payload?:object,actor="office",key=randomUUID())=>
      app.inject({url,method:payload?"POST":"GET",payload,headers:{"x-clerk-user-id":actor,"idempotency-key":key}});
    const draft=async()=> {
      const res=await call(api,{customerId:customer!.id,propertyId:p!.id,totalCents:120000});
      expect(res.statusCode,res.body).toBe(201);
      return api+"/"+res.json().estimateId;
    };
    const legacy=await draft();
    expect((await call(legacy+"/send",{})).statusCode).toBe(200);
    const key=randomUUID();
    const approvals=await Promise.all([key,key,randomUUID()].map(k=>call(legacy+"/approve",{},"office",k)));
    expect(approvals.map(r=>r.statusCode)).toEqual([200,200,200]);
    expect(new Set(approvals.map(r=>r.json().jobId)).size).toBe(1);
    expect((await call(legacy+"/send",{},"office",key)).statusCode).toBe(409);
    expect((await call(api,{customerId:customer!.id,propertyId:randomUUID()})).statusCode).toBe(400);
    expect(await q`select id from jobs`).toHaveLength(1);

    const path=await draft(),digital=path+"/digital";
    const offer={version:0,revision:0,deadline:new Date(Date.now()+3600000).toISOString(),
      assets:"Fence",terms:"Fixed price",exclusions:"Gate",lines:[
      {description:"Paint",category:"labor",optional:false,cents:10000},
      {description:"Trim",category:"labor",optional:true,cents:5000}]};
    expect((await call(digital+"/save",offer,"tech")).statusCode).toBe(403);
    expect((await call(digital+"/save",offer)).statusCode).toBe(200);
    expect((await call(path+"/send",{})).statusCode).toBe(409);
    const issue={version:1,revision:1,verified:true};
    const credentials=(await call(digital+"/issue",issue)).json();
    expect(credentials.pin).toBeTruthy();
    expect((await call(path+"/approve",{})).statusCode).toBe(409);
    const quote={...credentials,version:1};
    expect((await call("/quote/review",quote)).statusCode).toBe(200);
    expect((await call("/quote/question",{...quote,question:"When?"})).statusCode).toBe(200);
    const decision={...quote,selected:[1],signer:"Demo",decision:"approved",consent:true,totalCents:15000};
    expect((await call("/quote/decide",{...decision,totalCents:10})).statusCode).toBe(404);
    const results=await Promise.all([1,2].map(()=>call("/quote/decide",decision)));
    expect(results.map(r=>r.statusCode)).toEqual([200,200]);
    expect(await q`select id from jobs`).toHaveLength(2);
    expect((await call(digital)).body).not.toContain(credentials.secret);

    const second=(await draft())+"/digital";
    await call(second+"/save",offer);
    const issueSecond=async(action="issue")=>(await call(second+"/"+action,issue)).json();
    const first=await issueSecond();
    for(let i=0;i<5;i++) await call("/quote/review",{...first,pin:"000000"});
    expect((await call("/quote/review",first)).statusCode).toBe(404);
    const rotated=await issueSecond("rotate");
    await issueSecond("revoke");
    expect((await call("/quote/review",rotated)).statusCode).toBe(404);
    const active=await issueSecond("rotate");
    expect((await call(second+"/save",{...offer,version:1})).statusCode).toBe(200);
    expect((await call("/quote/review",active)).statusCode).toBe(200);
    const replacement=(await call(second+"/issue",{...issue,version:2})).json();
    expect((await call("/quote/review",active)).statusCode).toBe(404);
    const decline={...decision,...replacement,version:2,decision:"declined",consent:false};
    expect((await call("/quote/decide",decline)).statusCode).toBe(200);
    expect(await q`select id from jobs`).toHaveLength(2);
    const third=(await draft())+"/digital";
    await call(third+"/save",offer);
    const expired=(await call(third+"/issue",issue)).json();
    await q`update digital_terms set deadline=now()-interval '1 day' where state='sent'`;
    expect((await call("/quote/review",expired)).statusCode).toBe(404);
    expect((await call(third)).json().versions[0].state).toBe("expired");
    const race=(await draft())+"/digital";
    await call(race+"/save",offer);
    const current=(await call(race+"/issue",issue)).json();
    await call(race+"/save",{...offer,version:1});
    const raceResults=await Promise.all([call(race+"/issue",{...issue,version:2}),call("/quote/decide",{...decision,...current})]);
    expect(raceResults.filter(r=>r.statusCode===200)).toHaveLength(1);
    if(process.env.RUN_ESTIMATE_BROWSER==="1"){
      const fixture=(await draft()).split("/").pop();
      await app.listen({host:"127.0.0.1",port: Number(process.env.PREVIEW_API_PORT ?? 4311)});
      const result=await promisify(execFile)(process.execPath,
        ["node_modules/@playwright/test/cli.js","test","digital-estimates.spec.ts"],{
          cwd:"../web",env:{...process.env,DIGITAL_FIXTURE:fixture,DIGITAL_SESSION:tokens.get("office"),
          PLAYWRIGHT_BASE_URL:process.env.PREVIEW_WEB_URL ?? "http://127.0.0.1:4632"},
        }).catch(error=>{throw new Error(error.stdout+error.stderr)});
      console.log(result.stdout);
    }
  } finally {
    await app.close();
    if (created) await q.unsafe("drop schema "+schema+" cascade");
    await q.end();vi.unstubAllEnvs();
  }
},90000);
