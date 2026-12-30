import { pgTable, uuid, text, jsonb, timestamp, uniqueIndex, index } from "drizzle-orm/pg-core";
import { tenants } from "./tenancy.js";
import { jobs } from "./job.js";
import { invoices } from "./invoice.js";

export type FieldBillableLine = { kind: "part" | "labor"; description: string; quantity: number; unitPriceCents: number };
export type FieldPhoto = { mime: "image/jpeg" | "image/png" | "image/webp"; data: string; caption: string };
export const fieldCopilotReports = pgTable("field_copilot_reports",{
 id:uuid("id").primaryKey().defaultRandom(),
 tenantId:uuid("tenant_id").notNull().references(()=>tenants.id,{onDelete:"cascade"}),
 jobId:uuid("job_id").notNull().references(()=>jobs.id,{onDelete:"cascade"}),
 authorSubject:text("author_subject").notNull(),submissionKey:text("submission_key").notNull(),
 notes:text("notes").notNull(),
 billableLines:jsonb("billable_lines").$type<FieldBillableLine[]>().notNull().default([]),
 photos:jsonb("photos").$type<FieldPhoto[]>().notNull().default([]),
 invoiceId:uuid("invoice_id").references(()=>invoices.id,{onDelete:"set null"}),
 confirmedAt:timestamp("confirmed_at",{withTimezone:true}).notNull().defaultNow()
},t=>[uniqueIndex("field_copilot_submission_idx").on(t.tenantId,t.jobId,t.authorSubject,t.submissionKey),index("field_copilot_job_idx").on(t.tenantId,t.jobId,t.confirmedAt)]);
