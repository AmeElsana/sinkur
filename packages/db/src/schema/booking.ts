import { sql } from "drizzle-orm";
import { boolean, check, foreignKey, index, integer, jsonb, pgTable, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { tenants } from "./tenancy.js";
import { jobs } from "./job.js";
import { visitInvitations } from "./visit-invitations.js";

const tenant = () => uuid("tenant_id").notNull();
const id = () => uuid("id").primaryKey().defaultRandom();
const created = () => timestamp("created_at",{withTimezone:true}).notNull().defaultNow();
const request = () => uuid("request_id").notNull();

export const visitRequests = pgTable("visit_requests", {
  id:id(),tenantId:tenant().references(()=>tenants.id),invitationId:uuid("invitation_id").unique().notNull(),
  intake:jsonb("intake").notNull(),zone:text("zone").notNull(),status:text("status").notNull().default("pending"),
  version:integer("version").notNull().default(1),appointmentVersion:integer("appointment_version").notNull().default(0),
  jobId:uuid("job_id"), startsAt:timestamp("starts_at",{withTimezone:true}),endsAt:timestamp("ends_at",{withTimezone:true}),
  crew:jsonb("crew").$type<string[]>().notNull().default([]),createdAt:created(),reason:text("reason"),
}, t=>[
  unique().on(t.tenantId,t.id),
  check("visit_requests_status_check",sql`${t.status} in ('pending','confirmed','declined','canceled','completed')`),
  foreignKey({columns:[t.tenantId,t.invitationId],foreignColumns:[visitInvitations.tenantId,visitInvitations.id]}),
  foreignKey({columns:[t.tenantId,t.jobId],foreignColumns:[jobs.tenantId,jobs.id]}),
  uniqueIndex("booking_active_job").on(t.tenantId,t.jobId).where(sql`${t.status}='confirmed'`),
  index("booking_queue").on(t.tenantId,t.createdAt.desc(),t.id),
]);

export const bookingAccess = pgTable("booking_access",{
  digest:text("digest").primaryKey(),tenantId:tenant(),requestId:request(),appointmentVersion:integer("appointment_version").notNull(),
  expiresAt:timestamp("expires_at",{withTimezone:true}).notNull().default(sql`statement_timestamp()+interval '24 hours'`),
  revokedAt:timestamp("revoked_at",{withTimezone:true}),
},t=>[foreignKey({columns:[t.tenantId,t.requestId],foreignColumns:[visitRequests.tenantId,visitRequests.id]})]);

export const bookingChanges = pgTable("booking_changes",{
  id:id(),tenantId:tenant(),requestId:request(),appointmentVersion:integer("appointment_version").notNull(),
  windows:jsonb("windows").notNull(),status:text("status").notNull().default("pending"),createdAt:created(),
},t=>[
  foreignKey({columns:[t.tenantId,t.requestId],foreignColumns:[visitRequests.tenantId,visitRequests.id]}),
  uniqueIndex("booking_open_change").on(t.tenantId,t.requestId).where(sql`${t.status}='pending'`),
]);

export const bookingAudit = pgTable("booking_audit",{
  id:id(),tenantId:tenant().references(()=>tenants.id),requestId:uuid("request_id"),actor:text("actor").notNull(),
  action:text("action").notNull(),denied:boolean("denied").notNull().default(false),createdAt:created(),
},t=>[foreignKey({columns:[t.tenantId,t.requestId],foreignColumns:[visitRequests.tenantId,visitRequests.id]})]);

export const bookingOutbox = pgTable("booking_outbox",{
  id:id(),tenantId:tenant(),requestId:request(),version:integer("version").notNull(),event:text("event").notNull(),
  recipient:text("recipient").notNull(),body:text("body").notNull(),attempts:integer("attempts").notNull().default(0),createdAt:created(),
},t=>[
  foreignKey({columns:[t.tenantId,t.requestId],foreignColumns:[visitRequests.tenantId,visitRequests.id]}),
  unique().on(t.tenantId,t.requestId,t.version,t.event,t.recipient),
]);
