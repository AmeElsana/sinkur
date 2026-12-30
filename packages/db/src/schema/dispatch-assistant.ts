import { pgTable, uuid, text, timestamp, boolean, jsonb, integer, uniqueIndex } from "drizzle-orm/pg-core";
import { tenants } from "./tenancy.js";
import { jobs } from "./job.js";

export const dispatchTechnicianProfiles = pgTable("dispatch_technician_profiles", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, {onDelete:"cascade"}),
  technicianClerkUserId: text("technician_clerk_user_id").notNull(),
  displayName: text("display_name").notNull(),
  skills: jsonb("skills").$type<string[]>().notNull().default([]),
  servicePostals: jsonb("service_postals").$type<string[]>().notNull().default([]),
  serviceCities: jsonb("service_cities").$type<string[]>().notNull().default([]),
  dispatchable: boolean("dispatchable").notNull().default(true),
  updatedAt: timestamp("updated_at", {withTimezone:true}).notNull().defaultNow(),
}, t=>[uniqueIndex("dispatch_tech_tenant_uidx").on(t.tenantId,t.technicianClerkUserId)]);

export const dispatchJobRequirements = pgTable("dispatch_job_requirements", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, {onDelete:"cascade"}),
  jobId: uuid("job_id").notNull().references(() => jobs.id, {onDelete:"cascade"}),
  requiredSkills: jsonb("required_skills").$type<string[]>().notNull().default([]),
  urgency: text("urgency").notNull().default("normal"),
  durationMinutes: integer("duration_minutes"),
  updatedAt: timestamp("updated_at", {withTimezone:true}).notNull().defaultNow(),
}, t=>[uniqueIndex("dispatch_requirement_tenant_job_uidx").on(t.tenantId,t.jobId)]);
