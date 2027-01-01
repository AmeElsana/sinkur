import { randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { sql } from "drizzle-orm";
import type { Db } from "@sinkur/db";
import { digest, enabled } from "./invitations.js";
import { requireDispatcher, can } from "../../plugins/tenant-auth.js";
import { appointmentConflicts } from "../../lib/appointment-conflicts.js";
import { instant, type intake } from "../../lib/booking-input.js";
import { recordTimeline } from "../../lib/timeline.js";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Input = Record<string, unknown>;
type RequestRow = {
  id:string; tenant_id:string; job_id:string|null; version:number; appointment_version:number;
  status:string; zone:string; crew:string[]; starts_at:string|null; ends_at:string|null;
  intake:NonNullable<ReturnType<typeof intake>>;
};
const uuid = /^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const fail = (message:string) => ({ error:"booking_conflict", message });
const staff = (tenant:string) => sql`
  select m.clerk_user_id as id, coalesce(p.display_name,m.clerk_user_id) as name,coalesce(p.skills,'[]') skills
  from staff_memberships m left join dispatch_technician_profiles p
  on p.tenant_id=m.tenant_id and p.technician_clerk_user_id=m.clerk_user_id
  where m.tenant_id=${tenant} and m.role='technician' and coalesce(p.dispatchable,true)
  and not exists(select 1 from membership_revocations v where v.tenant_id=m.tenant_id and v.subject=m.clerk_user_id)`;

async function reserve(tx:Tx, r:RequestRow, b:Input, changing:boolean) {
  const tenant = r.tenant_id;
  const job = changing ? r.job_id : b.jobId;
  if (typeof job !== "string" || !uuid.test(job) || b.verified !== true)
    return fail("Verify the customer, job and service address before confirming.");
  const crew = b.technicians;
  if (!Array.isArray(crew) || !crew.length || crew.length > 20 || crew.some(t => typeof t !== "string") || new Set(crew).size !== crew.length)
    return fail("Choose a crew.");
  if (typeof b.date==="string" && typeof b.from==="string" && typeof b.until==="string") {
    const from = instant(b.date,b.from,r.zone), until = instant(b.date,b.until,r.zone);
    if (!from || !until) return fail("Choose valid, unambiguous local times.");
    b.start = new Date(from).toISOString();
    b.end = new Date(until).toISOString();
  }

  const start = typeof b.start === "string" && b.start.endsWith("Z") ? Date.parse(b.start) : NaN;
  const end = typeof b.end === "string" && b.end.endsWith("Z") ? Date.parse(b.end) : NaN;
  if (!(start > Date.now() && end > start && end-start <= 86400000)) return fail("Choose a future visit of up to one day.");
  const a = r.intake.address;
  const [match] = await tx.execute<{status:string;skills:string[]}>(sql`
    select j.status,coalesce(d.required_skills,'[]') skills from jobs j
    join properties p on p.tenant_id=j.tenant_id and p.id=j.property_id and p.customer_id=j.customer_id
    join customers c on c.id=j.customer_id and c.tenant_id=j.tenant_id
    left join dispatch_job_requirements d on d.job_id=j.id and d.tenant_id=j.tenant_id
    where j.tenant_id=${tenant} and j.id=${job} and not j.legacy_historical
    and lower(trim(c.email))=${r.intake.email}
    and lower(trim(p.line1))=lower(${a.street}) and lower(trim(coalesce(p.unit,'')))=lower(${a.unit})
    and lower(trim(p.city))=lower(${a.city}) and lower(trim(p.state))=lower(${a.region})
    and lower(trim(p.postal))=lower(${a.postalCode}) for update of j,p,c`);
  if (!match || !(changing ? ["scheduled","on_hold"] : ["unscheduled","on_hold"]).includes(match.status))
    return fail("Choose an eligible job with matching email, address and unit. Active work must be put on hold first.");
  const [linked] = await tx.execute(sql`select id from visit_requests where tenant_id=${tenant}
    and job_id=${job} and status='confirmed' and id<>${r.id}`);
  if (linked) return fail("This job already has a confirmed visit. Manage the existing booking.");
  const roster = await tx.execute<{id:string;skills:string[]}>(staff(tenant));
  const people = roster.filter(t => crew.includes(t.id));
  if (people.length !== crew.length || match.skills.some(skill => !people.some(t => t.skills.includes(skill))))
    return fail("Check dispatch availability and required skills.");
  const previous = await tx.execute<{id:string;technician_clerk_user_id:string}>(sql`
    select id,technician_clerk_user_id from appointments where tenant_id=${tenant} and booking_id=${r.id}
    and status='confirmed' for update`);
  const startsAt = new Date(start), endsAt = new Date(end);
  for (const tech of crew.sort()) {
    const old = previous.find(x => x.technician_clerk_user_id === tech);
    const conflicts = await appointmentConflicts(tx, { tenantId:tenant, jobId:job, startsAt, endsAt, technicianClerkUserId:tech }, old?.id);
    if (conflicts.length) return { ...fail("A crew member is already booked. Choose a different time or crew."), conflicts };
  }
  await tx.execute(sql`update jobs set status='scheduled',updated_at=now() where id=${job} and tenant_id=${tenant}`);
  await tx.execute(sql`update job_assignments set active=false where tenant_id=${tenant} and job_id=${job} and active`);
  for (const old of previous) {
    const keep = crew.includes(old.technician_clerk_user_id);
    await tx.execute(sql`update appointments set version=version+1,updated_at=now(),
      ${keep ? sql`starts_at=${startsAt.toISOString()}, ends_at=${endsAt.toISOString()}` : sql`status='canceled'`}
      where tenant_id=${tenant} and id=${old.id}`);
  }
  for (const tech of crew) {
    await tx.execute(sql`insert into job_assignments(tenant_id,job_id,technician_clerk_user_id,scheduled_at)
      values(${tenant},${job},${tech},${startsAt.toISOString()})`);
    if (!previous.some(x => x.technician_clerk_user_id === tech))
      await tx.execute(sql`insert into appointments(tenant_id,job_id,booking_id,technician_clerk_user_id,starts_at,ends_at,status,created_by)
        values(${tenant},${job},${r.id},${tech},${startsAt.toISOString()},${endsAt.toISOString()},'confirmed',${String(b.actor)})`);
  }
  r.job_id = job;
  r.crew = crew;
  r.starts_at = startsAt.toISOString();
  r.ends_at = endsAt.toISOString();
  r.status = "confirmed";
  return null;
}

export function registerBookingOffice(app:FastifyInstance, db:Db) {
  const root = "/v1/tenants/:tenantId/booking-requests";
  for (const action of ["list","detail","delivery-preview","confirm","decline","accept-change","decline-change","cancel","issue-access","revoke-access","retry-delivery","reschedule"] as const) {
    const read = ["list","detail","delivery-preview"].includes(action);
    app.route<{Params:{tenantId:string;id?:string};Body:Input;Querystring:{offset?:string}}>({
      method: read ? "GET" : "POST",
      url: root + (action==="list" ? "" : action==="detail" ? "/:id" : "/:id/"+action),
      async handler(req,reply) {
        reply.header("Cache-Control","no-store");
        const auth = req.auth;
        if (!enabled(req) || !auth?.userId) return reply.code(404).send({error:"unavailable"});
        const {tenantId:t,clerkUserId:actor} = auth;
        const {id} = req.params;
        const audit = (denied:boolean, target:string|null=null) => sql`
          insert into booking_audit(tenant_id,actor,action,denied,request_id) values(${t},${actor},${action},${denied},${target})`;
        if (auth.role==="technician" || !requireDispatcher(auth) || t!==req.params.tenantId ||
            (!["list","detail"].includes(action) && !can(auth,"schedule.manage"))) {
          await db.execute(audit(true));
          return reply.code(403).send({error:"forbidden"});
        }
        if (action==="list" || action==="detail") {
          const offset = Number(req.query.offset ?? 0);
          if (!Number.isSafeInteger(offset) || offset<0 || (id && !uuid.test(id))) return reply.code(400).send({error:"invalid"});
          const items = await db.execute(sql`
            select r.*,c.windows proposed, j.status job_status,
              coalesce((select jsonb_agg(jsonb_build_object('id',candidate.id,'name',owner.name,
                'ref',coalesce(candidate.legacy_work_order_ref,left(candidate.id::text,8)), 'type',candidate.type))
                from jobs candidate join customers owner on owner.id=candidate.customer_id and owner.tenant_id=candidate.tenant_id
                join properties site on site.id=candidate.property_id and site.tenant_id=candidate.tenant_id and site.customer_id=owner.id
                where r.status='pending' and candidate.tenant_id=r.tenant_id and candidate.status in ('unscheduled','on_hold')
                  and not candidate.legacy_historical and lower(trim(owner.email))=r.intake->>'email'
                  and lower(trim(site.line1))=lower(r.intake#>>'{address,street}')
                  and lower(trim(coalesce(site.unit,'')))=lower(r.intake#>>'{address,unit}')
                  and lower(trim(site.city))=lower(r.intake#>>'{address,city}')
                  and lower(trim(site.state))=lower(r.intake#>>'{address,region}')
                  and lower(trim(site.postal))=lower(r.intake#>>'{address,postalCode}')
                  and not exists(select 1 from visit_requests active where active.tenant_id=r.tenant_id
                    and active.job_id=candidate.id and active.status='confirmed')), '[]') matches
            from visit_requests r
            left join booking_changes c on c.tenant_id=r.tenant_id and c.request_id=r.id and c.status='pending'
            left join jobs j on j.tenant_id=r.tenant_id and j.id=r.job_id
            where r.tenant_id=${t} ${id ? sql`and r.id=${id}` : sql``}
            order by (c.id is not null) desc,(r.status='pending') desc,r.created_at desc,r.id limit 25 offset ${offset}`);
          if (id && !items.length) { await db.execute(audit(true)); return reply.code(404).send({error:"unavailable"}); }
          return { items, technicians:await db.execute(staff(t)), maySchedule:can(auth,"schedule.manage") };
        }
        const b = req.body ?? {};
        const result = await db.transaction(async tx => {
          const [r] = id && uuid.test(id) ? await tx.execute<RequestRow>(sql`
            select * from visit_requests where tenant_id=${t} and id=${id} for update`) : [];
          if (!r) { await tx.execute(audit(true)); return null; }
          if (action==="delivery-preview") return {items:await tx.execute(sql`
            select event,recipient,body,attempts,created_at from booking_outbox where tenant_id=${t} and request_id=${id} order by version desc`)};
          if (r.version!==b.version) return {...fail("This request changed. Review the latest details."),current:r};
          const revoke = () => tx.execute(sql`update booking_access set revoked_at=now() where tenant_id=${t} and request_id=${id} and revoked_at is null`);
          if (["issue-access","revoke-access","retry-delivery"].includes(action)) {
            if (action!=="retry-delivery" && r.status!=="confirmed") return fail("Confirm the visit first.");
            const issue = action!=="revoke-access" && r.status==="confirmed";
            if (issue && b.callbackVerified!==true) {
              await tx.execute(audit(true,r.id));
              return fail("Verify the recipient by independent callback first.");
            }
            if (action==="retry-delivery") {
              const retry = await tx.execute(sql`update booking_outbox set attempts=attempts+1 where id=(
                select id from booking_outbox where tenant_id=${t} and request_id=${id} order by version desc limit 1) returning id`);
              if (!retry.length) return fail("No notice to retry.");
            }
            await revoke();
            const secret = issue ? randomBytes(32).toString("base64url") : undefined;
            if (secret) await tx.execute(sql`insert into booking_access(tenant_id,request_id,appointment_version,digest)
              values(${t},${id},${r.appointment_version},${digest(secret)})`);
            await tx.execute(audit(false,r.id));
            await tx.execute(sql`update visit_requests set version=version+1 where tenant_id=${t} and id=${id}`);
            return {secret,version:r.version+1};
          }
          const initial = action==="confirm" || action==="decline";
          if (r.status!==(initial ? "pending" : "confirmed")) return fail("This decision is no longer available.");
          if (!initial && b.appointmentVersion!==r.appointment_version) return fail("Refresh the appointment.");
          const reason = typeof b.reason==="string" ? b.reason.trim().slice(0,500) : "";
          if (["decline","decline-change","cancel"].includes(action) && !reason) return fail("Enter a reason.");
          if (action.endsWith("-change")) {
            const [change] = await tx.execute(sql`select id from booking_changes where tenant_id=${t} and request_id=${id}
              and appointment_version=${r.appointment_version} and status='pending' for update`);
            if (!change) return fail("There is no pending change.");
          }
          if (action==="confirm" || action==="accept-change" || action==="reschedule") {
            const error = await reserve(tx,r,{...b,actor},!initial);
            if (error) return error;
          } else if (action==="decline") r.status="declined";
          else if (action==="cancel") {
            const [job] = await tx.execute(sql`select status from jobs where tenant_id=${t} and id=${r.job_id} for update`);
            if (job?.status!=="scheduled") return fail("Only an upcoming scheduled visit can be released.");
            await tx.execute(sql`update jobs set status='unscheduled',updated_at=now() where id=${r.job_id} and tenant_id=${t}`);
            await tx.execute(sql`update job_assignments set active=false where tenant_id=${t} and job_id=${r.job_id}`);
            await tx.execute(sql`update appointments set status='canceled',version=version+1,updated_at=now()
              where tenant_id=${t} and booking_id=${id} and status='confirmed'`);
            r.status="canceled";
          }
          if (action!=="decline-change") { await revoke(); r.appointment_version++; }
          await tx.execute(sql`update booking_changes set status=${action==="accept-change" ? "accepted" : "closed"}
            where tenant_id=${t} and request_id=${id} and status='pending'`);
          await tx.execute(sql`update visit_requests set version=version+1,status=${r.status},reason=${reason},
            appointment_version=${r.appointment_version},job_id=${r.job_id},crew=${JSON.stringify(r.crew)}::jsonb,
            starts_at=${r.starts_at},ends_at=${r.ends_at} where tenant_id=${t} and id=${id}`);
          const format = (s:string) => new Date(s).toLocaleString("en-US",{timeZone:r.zone});
          const body = r.status==="confirmed" ?
            (action==="decline-change" ? "Your original appointment remains confirmed. " : "Visit confirmed. ") +
            format(r.starts_at!)+" – "+format(r.ends_at!)+" ("+r.zone+")." :
            r.status==="declined" ? "We cannot accommodate this request. Please contact the office." : "Your visit has been canceled.";
          await tx.execute(sql`insert into booking_outbox(tenant_id,request_id,version,event,recipient,body)
            values(${t},${id},${r.version+1},${action},${r.intake.email},${body})`);
          await tx.execute(audit(false,r.id));
          if (r.job_id) await recordTimeline(tx,{tenantId:t,aggregateType:"job",aggregateId:r.job_id,
            actorSubject:actor,eventType:"booking_"+action.replace("-","_"),payload:{requestId:id,start:r.starts_at,end:r.ends_at,crew:r.crew,reason}});
          const [appt] = await tx.execute(sql`select id from appointments where tenant_id=${t} and booking_id=${id} and status='confirmed' order by id limit 1`);
          return {status:r.status,version:r.version+1,appointmentId:appt?.id};
        });
        if (!result) return reply.code(404).send({error:"unavailable"});
        return reply.code("error" in result ? 409 : 200).send(result);
      },
    });
  }
}
