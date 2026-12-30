import { pgTable,uuid,text,timestamp,integer,jsonb,boolean,index } from "drizzle-orm/pg-core";
import { tenants } from "./tenancy.js";
import { jobs } from "./job.js";
import { emailDocuments } from "./email-workspace.js";
export const jobCosts=pgTable("job_costs",{
 id:uuid("id").primaryKey().defaultRandom(),
 tenantId:uuid("tenant_id").notNull().references(()=>tenants.id,{onDelete:"cascade"}),
 jobId:uuid("job_id").notNull().references(()=>jobs.id,{onDelete:"restrict"}),
 category:text("category").notNull(),description:text("description").notNull(),amountCents:integer("amount_cents").notNull(),
 minutes:integer("minutes"),hourlyRateCents:integer("hourly_rate_cents"),
 receiptId:uuid("receipt_id").references(()=>emailDocuments.id,{onDelete:"restrict"}),
 version:integer("version").notNull().default(1),voidedAt:timestamp("voided_at",{withTimezone:true}),
 createdAt:timestamp("created_at",{withTimezone:true}).notNull().defaultNow(),updatedAt:timestamp("updated_at",{withTimezone:true}).notNull().defaultNow()
},t=>[index("job_costs_tenant_job_idx").on(t.tenantId,t.jobId)]);
export const jobCostAudit=pgTable("job_cost_audit",{
 id:uuid("id").primaryKey().defaultRandom(),tenantId:uuid("tenant_id").notNull().references(()=>tenants.id,{onDelete:"cascade"}),
 jobId:uuid("job_id").notNull().references(()=>jobs.id,{onDelete:"restrict"}),entryId:uuid("entry_id").references(()=>jobCosts.id,{onDelete:"restrict"}),
 action:text("action").notNull(),actorSubject:text("actor_subject").notNull(),beforeValues:jsonb("before_values"),afterValues:jsonb("after_values"),reason:text("reason").notNull(),
 createdAt:timestamp("created_at",{withTimezone:true}).notNull().defaultNow()
},t=>[index("job_cost_audit_tenant_job_idx").on(t.tenantId,t.jobId)]);
export const jobCostCoverage=pgTable("job_cost_coverage",{
 jobId:uuid("job_id").primaryKey().references(()=>jobs.id,{onDelete:"cascade"}),
 tenantId:uuid("tenant_id").notNull().references(()=>tenants.id,{onDelete:"cascade"}),
 materials:boolean("materials").notNull().default(false),labor:boolean("labor").notNull().default(false),other:boolean("other").notNull().default(false),billing:boolean("billing").notNull().default(false),billingSnapshot:text("billing_snapshot").notNull(),
 confirmedAt:timestamp("confirmed_at",{withTimezone:true}).notNull().defaultNow(),confirmedBy:text("confirmed_by").notNull()
});
