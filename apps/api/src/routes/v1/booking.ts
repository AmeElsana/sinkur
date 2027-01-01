import type { FastifyInstance } from "fastify";
import type { Db } from "@sinkur/db";
import { sql } from "drizzle-orm";
import { digest, enabled } from "./invitations.js";
import { businessZone, intake, windows } from "../../lib/booking-input.js";
import { registerBookingOffice } from "./booking-office.js";

type Body = Record<string, unknown>;
const unavailable = { error: "unavailable" };
const invalid = { error: "invalid", message: "Check your contact information and choose future, non-overlapping times in the business time zone." };
const stamp = (v: string) => new Date(v).toISOString().replace(/[-:]/g, "").replace(".000", "");

export function registerBooking(app: FastifyInstance, db: Db) {
  registerBookingOffice(app, db);
  const hits = new Map<string, number>();
  let minute = 0;
  function limited(key: string, max: number) {
    const now = Math.floor(Date.now()/60000);
    if (now !== minute) { minute = now; hits.clear(); }
    const count = (hits.get(key) ?? 0) + 1;
    hits.set(key, count);
    return count > max;
  }
  for (const action of ["requests","details","changes","calendar"] as const) {
    app.post<{ Body: Body }>("/visit/" + action, { bodyLimit: 8192 }, async (req, reply) => {
      reply.header("Cache-Control","no-store");
      const secret = req.body?.secret;
      if (!enabled(req) || typeof secret !== "string" || !/^[\w-]{43}$/.test(secret)) return reply.code(404).send(unavailable);
      const key = digest(secret);
      if (limited(req.ip,120) || limited(key,20)) return reply.code(429).send({message:"Please wait a minute before trying again."});
      const result = await db.transaction(async tx => {
        if (action === "requests") {
          const [invite] = await tx.execute<{id:string; tenant_id:string}>(sql`
            select id,tenant_id from visit_invitations where digest=${key} and purpose='visit_request'
            and revoked_at is null and expires_at > clock_timestamp() for update`);
          if (!invite) return null;
          const [prior] = await tx.execute<{zone:string}>(sql`select zone from visit_requests where invitation_id=${invite.id}`);
          const zone = prior?.zone ?? businessZone();
          const data = intake(req.body, zone, !prior);
          if (!data) return invalid;
          const json = JSON.stringify(data);
          if (prior) {
            const [same] = await tx.execute(sql`select id from visit_requests where invitation_id=${invite.id} and intake=${json}::jsonb`);
            if (!same) return null;
          } else {
            await tx.execute(sql`with added as (
              insert into visit_requests(tenant_id,invitation_id,intake,zone)
              values(${invite.tenant_id},${invite.id},${json}::jsonb,${zone}) returning tenant_id,id)
              insert into booking_audit(tenant_id,request_id,actor,action) select tenant_id,id,'recipient','request' from added`);
          }
          return { status:"pending" };
        }
        const [r] = await tx.execute<{id:string;tenant_id:string;zone:string;starts_at:string;ends_at:string;appointment_version:number;business:string}>(sql`
          select r.*,coalesce(p.business_name,t.name) business from booking_access a
          join visit_requests r on r.tenant_id=a.tenant_id and r.id=a.request_id and r.appointment_version=a.appointment_version
          join tenants t on t.id=r.tenant_id left join business_profiles p on p.tenant_id=t.id
          where a.digest=${key} and a.revoked_at is null and a.expires_at>clock_timestamp() and r.status='confirmed'
          for update of r`);
        if (!r) return null;
        const [active] = await tx.execute(sql`select 1 from booking_access where digest=${key} and revoked_at is null and expires_at>clock_timestamp()`);
        if (!active) return null;
        if (action === "calendar") {
          return ["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Sinkur//Visit//EN","BEGIN:VEVENT",
            "UID:" + r.id + "@sinkur.local","SEQUENCE:" + r.appointment_version,
            "DTSTAMP:" + stamp(new Date().toISOString().slice(0,19)+"Z"),
            "DTSTART:" + stamp(r.starts_at),"DTEND:" + stamp(r.ends_at),
            "SUMMARY:Service visit","END:VEVENT","END:VCALENDAR",""].join("\r\n");
        }
        if (action === "details") return { businessName:r.business, start:r.starts_at, end:r.ends_at, zone:r.zone, version:r.appointment_version };
        const preferred = windows(req.body.windows, r.zone);
        if (!preferred || req.body.version !== r.appointment_version) return invalid;
        const json = JSON.stringify(preferred);
        const [prior] = await tx.execute(sql`select windows=${json}::jsonb as same from booking_changes where request_id=${r.id} and status='pending'`);
        if (prior) return prior.same ? {status:"pending"} : invalid;
        await tx.execute(sql`insert into booking_changes(tenant_id,request_id,appointment_version,windows)
          values(${r.tenant_id},${r.id},${r.appointment_version},${json}::jsonb)`);
        await tx.execute(sql`update visit_requests set version=version+1 where id=${r.id}`);
        await tx.execute(sql`insert into booking_audit(tenant_id,request_id,actor,action) values(${r.tenant_id},${r.id},'recipient','change')`);
        return { status:"pending" };
      });
      if (!result) return reply.code(404).send(unavailable);
      if (result === invalid) return reply.code(400).send(invalid);
      if (typeof result === "string") return reply.type("text/calendar; charset=utf-8").header("Content-Disposition",'attachment; filename="visit.ics"').send(result);
      return result;
    });
  }
}
