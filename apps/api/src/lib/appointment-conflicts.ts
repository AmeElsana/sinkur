import { and, eq, gt, inArray, lt, ne, sql } from "drizzle-orm";
import { appointments, type Db } from "@sinkur/db";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Slot = Pick<typeof appointments.$inferInsert, "jobId" | "tenantId" | "startsAt" | "endsAt" | "status" | "technicianClerkUserId">;

// Keep the lock until the write commits. Under READ COMMITTED the following
// SELECT sees reservations committed while this transaction waited.
export async function appointmentConflicts(tx: Tx, slot: Slot, exceptId?: string) {
  const tech = slot.technicianClerkUserId;
  if (!tech || slot.status === "done" || slot.status === "canceled") return [];
  const key = "appointment:" + slot.tenantId.toLowerCase() + ":" + tech;
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
  const visits = await tx.select({
    id: appointments.id, jobId: appointments.jobId,
    startsAt: appointments.startsAt, endsAt: appointments.endsAt,
  }).from(appointments).where(and(
    eq(appointments.tenantId, slot.tenantId),
    eq(appointments.technicianClerkUserId, tech),
    inArray(appointments.status, ["planned", "confirmed"]),
    lt(appointments.startsAt, slot.endsAt), gt(appointments.endsAt, slot.startsAt),
    exceptId ? ne(appointments.id, exceptId) : undefined,
  ));
  const assignments = await tx.execute<{id:string;jobId:string;startsAt:string;endsAt:string}>(sql`
    select a.id,a.job_id as "jobId",a.scheduled_at as "startsAt",
      a.scheduled_at + coalesce(d.duration_minutes,60)*interval '1 minute' as "endsAt"
    from job_assignments a join jobs j on j.tenant_id=a.tenant_id and j.id=a.job_id
    left join dispatch_job_requirements d on d.job_id=j.id and d.tenant_id=j.tenant_id
    where a.tenant_id=${slot.tenantId} and a.technician_clerk_user_id=${tech} and a.active
    and j.status in ('scheduled','en_route','on_site') and a.job_id <> ${slot.jobId}
    and a.scheduled_at < ${slot.endsAt.toISOString()} and a.scheduled_at + coalesce(d.duration_minutes,60)*interval '1 minute' > ${slot.startsAt.toISOString()}
    and not exists (select 1 from visit_requests r where r.tenant_id=j.tenant_id and r.job_id=j.id and r.status='confirmed')`);
  return [...visits, ...assignments];
}
