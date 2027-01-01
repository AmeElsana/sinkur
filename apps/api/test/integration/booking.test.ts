import { randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { expect, it, vi } from "vitest";
import Fastify from "fastify";
import { createDb } from "@sinkur/db";
import { registerTenantAuth } from "../../src/plugins/tenant-auth.js";
import { registerInvitations } from "../../src/routes/v1/invitations.js";
import { registerBooking } from "../../src/routes/v1/booking.js";
import { registerOperations } from "../../src/routes/v1/operations.js";
import { createSession, localSubject } from "../../src/lib/local-auth.js";
import { instant } from "../../src/lib/booking-input.js";

it("handles seasonal clock changes",()=>{
  expect(instant("2030-03-10","02:30","America/New_York")).toBeNull();
  expect(instant("2030-11-03","01:30","America/New_York")).toBeNull();
  expect(instant("2030-07-01","12:30","America/New_York")).toBe(Date.parse("2030-07-01T16:30Z"));
});

it.runIf(process.env.RUN_BOOKING_TESTS==="1")("reserves atomically, maintains access and preserves confirmed visits",async()=>{
  if (!process.env.DATABASE_URL) loadEnvFile("../../.env");
  const url = new URL(process.env.DATABASE_URL!);
  if (!["127.0.0.1","localhost"].includes(url.hostname)) throw new Error("Local tests only");
  const schema = "booking_test_"+randomUUID().replaceAll("-","");
  url.searchParams.set("search_path",schema);
  const db = createDb(url.href), q = db.$client;
  const app = Fastify();
  const t="11111111-1111-4111-8111-111111111111", job=randomUUID(), other=randomUUID();
  const root="/v1/tenants/"+t, api=root+"/booking-requests";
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
    const crew=(await q`select clerk_user_id from staff_memberships where role='technician'`).map(v=>v.clerk_user_id);
    const [customer]=await q`insert into customers(tenant_id,name,email) values(${t},'Demo Home','home@example.test') returning id`;
    const [p]=await q`insert into properties(tenant_id,customer_id,line1,city,state,postal)
      values(${t},${customer!.id},'1 Demo St','Sample','NY','12345') returning id`;
    for (const id of [job,other]) await q`insert into jobs(id,tenant_id,customer_id,property_id,status,type)
      values(${id},${t},${customer!.id},${p!.id},'unscheduled','service')`;
    app.addHook("onRequest",async req=>{
      const token=tokens.get(String(req.headers["x-clerk-user-id"]));
      if(token) req.headers["x-sinkur-session"]=token;
    });
    await registerTenantAuth(app,db);
    registerInvitations(app,db);registerBooking(app,db);await registerOperations(app,db);
    const call=(url:string,payload?:object,actor="office")=>app.inject({url,method:payload?"POST":"GET",payload,headers:{"x-clerk-user-id":actor}});
    if(process.env.RUN_BOOKING_BROWSER==="1") {
      await app.listen({host:"127.0.0.1",port: Number(process.env.PREVIEW_API_PORT ?? 4311)});
      const result=await promisify(execFile)(process.execPath,["node_modules/@playwright/test/cli.js","test","booking.spec.ts"],{
        cwd:"../web",env:{...process.env,BOOKING_JOB:job,PLAYWRIGHT_BASE_URL:process.env.PREVIEW_WEB_URL ?? "http://127.0.0.1:4632"},
      }).catch(e=>{throw new Error(e.stdout+e.stderr)});
      console.log(result.stdout);
    }
    expect((await call(api,undefined,"tech")).statusCode).toBe(403);
    expect((await call(api.replace(t,randomUUID()))).statusCode).toBe(401);
    expect((await q`select * from booking_audit where denied and tenant_id=${t}`).length).toBe(2);
    const {secret}= (await call(root+"/visit-invitations",{})).json();
    const form={secret,name:"Demo Home",email:"home@example.test",phone:"555-0100",service:"Painting",description:"Room",
      address:{street:"1 Demo St",city:"Sample",region:"NY",postalCode:"12345"},windows:[{date:"2040-02-01",start:"10:00",end:"12:00"}]};
    expect((await call("/visit/requests",{...form,name:""})).statusCode).toBe(400);
    const expired=(await call(root+"/visit-invitations",{})).json();
    await q`update visit_invitations set expires_at=now() where id=${expired.item.id}`;
    expect((await call("/visit/requests",{...form,secret:expired.secret})).statusCode).toBe(404);
    const receipts=await Promise.all([1,2].map(()=>call("/visit/requests",form)));
    expect(receipts.map(r=>r.statusCode)).toEqual([200,200]);
    expect((await call("/visit/requests",{...form,name:"Changed"})).statusCode).toBe(404);
    const pending=(await call(api)).json().items.filter((r:any)=>r.status==="pending");
    expect(pending.length).toBe(1);
    const path=api+"/"+pending[0].id+"/";
    expect((await call(path+"decline",{version:1,reason:"Invalid role"},"tech")).statusCode).toBe(403);
    const confirm={version:1,jobId:job,verified:true,technicians:crew,date:"2040-02-01",from:"10:00",until:"12:00"};
    const manual=(from:string,until:string)=>call(root+"/jobs/"+other+"/appointments",{
      startsAt:"2040-02-01T"+from+"Z",endsAt:"2040-02-01T"+until+"Z",technicianClerkUserId:crew[0]});
    const [decision,race]=await Promise.all([call(path+"confirm",confirm),manual("10:00","12:00")]);
    expect([decision.statusCode,race.statusCode].sort(),decision.body+race.body).toEqual(decision.statusCode===200?[200,409]:[201,409]);
    if (race.statusCode===201) {
      await app.inject({url:root+"/appointments/"+race.json().appointment.id,method:"PATCH",headers:{"x-clerk-user-id":"office"},payload:{status:"canceled",version:1}});
      const again=await call(path+"confirm",confirm);
      expect(again.statusCode,again.body).toBe(200);
    }
    expect((await call(path+"confirm",confirm)).statusCode).toBe(409);
    expect((await manual("12:00","13:00")).statusCode).toBe(201);
    expect((await call(path+"issue-access",{version:2})).statusCode).toBe(409);
    const access=(await call(path+"issue-access",{version:2,callbackVerified:true})).json();
    const credential={secret:access.secret};
    expect((await call("/visit/calendar",credential)).body).toContain("BEGIN:VEVENT");
    const change={...credential,version:1,windows:[{date:"2040-02-01",start:"12:00",end:"13:00"}]};
    for(let i=0;i<2;i++) expect((await call("/visit/changes",change)).statusCode).toBe(200);
    const move={...confirm,version:4,appointmentVersion:1,from:"12:00",until:"13:00"};
    expect((await call(path+"accept-change",move)).statusCode).toBe(409);
    expect(new Date((await call("/visit/details",credential)).json().start).getUTCHours()).toBe(10);
    expect((await call(path+"accept-change",{...move,from:"13:00",until:"14:00"})).statusCode).toBe(200);
    expect((await call("/visit/details",credential)).statusCode).toBe(404);
    const retry=await call(path+"retry-delivery",{version:5,callbackVerified:true});
    expect(retry.statusCode).toBe(200);
    expect((await call(path+"delivery-preview")).json().items.length).toBe(2);
    expect((await call(path+"cancel",{version:6,appointmentVersion:2,reason:"Customer request"})).statusCode).toBe(200);
    const declined=(await call(root+"/visit-invitations",{})).json();
    await call("/visit/requests",{...form,secret:declined.secret});
    const latest=(await call(api)).json().items[0];
    expect((await call(api+"/"+latest.id+"/decline",{version:1,reason:"Outside service area"})).json().status).toBe("declined");
    expect((await call("/visit/details",{secret:retry.json().secret})).statusCode).toBe(404);
    expect((await q`select * from appointments where job_id=${job} and status='confirmed'`).length).toBe(0);
    expect(JSON.stringify(await q`select * from booking_audit`)).not.toContain(secret);
  } finally {
    await app.close();
    if (created) await q.unsafe("drop schema "+schema+" cascade");
    await q.end();vi.unstubAllEnvs();
  }
},90000);
