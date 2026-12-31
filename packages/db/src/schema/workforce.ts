import { pgTable, uuid, text, timestamp, date, integer, jsonb, boolean, bigint } from "drizzle-orm/pg-core";
import { tenants } from "./tenancy.js";
import { customers, properties } from "./customer.js";
import { jobs } from "./job.js";
import { invoices } from "./invoice.js";

export type Schedule = { frequency: "weekly" | "monthly" | "quarterly" | "yearly"; interval: number; anchor: string };
export type Availability = Partial<Record<"mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun", { start: string; end: string } | null>>;
export type TemplateContent = { title: string; intro: string; terms: string; footer: string; showLineDates?: boolean; accent?: string };

export const invoiceNumbering = pgTable("invoice_numbering", {
  tenantId: uuid("tenant_id").primaryKey().references(() => tenants.id, { onDelete: "cascade" }),
  prefix: text("prefix").notNull().default(""),
  nextNumber: bigint("next_number", { mode: "number" }).notNull().default(1001),
  padding: integer("padding").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const staffProfiles = pgTable("staff_profiles", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  clerkUserId: text("clerk_user_id"),
  name: text("name").notNull(),
  company: text("company"),
  email: text("email"),
  phone: text("phone"),
  trades: jsonb("trades").$type<string[]>().notNull().default([]),
  specialties: jsonb("specialties").$type<string[]>().notNull().default([]),
  serviceAreas: jsonb("service_areas").$type<string[]>().notNull().default([]),
  availability: jsonb("availability").$type<Availability>().notNull().default({}),
  notes: text("notes"),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const agreements = pgTable("agreements", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "restrict" }),
  propertyId: uuid("property_id").references(() => properties.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  scope: text("scope"),
  status: text("status").notNull().default("active"),
  startsOn: date("starts_on").notNull(),
  endsOn: date("ends_on"),
  serviceSchedule: jsonb("service_schedule").$type<Schedule>().notNull(),
  billingSchedule: jsonb("billing_schedule").$type<Schedule>().notNull(),
  billingAmountCents: integer("billing_amount_cents").notNull().default(0),
  createdBy: text("created_by").notNull(),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const agreementOccurrences = pgTable("agreement_occurrences", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  agreementId: uuid("agreement_id").notNull().references(() => agreements.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  dueOn: date("due_on").notNull(),
  jobId: uuid("job_id").references(() => jobs.id, { onDelete: "set null" }),
  invoiceId: uuid("invoice_id").references(() => invoices.id, { onDelete: "set null" }),
  createdBy: text("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const documentTemplates = pgTable("document_templates", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  name: text("name").notNull(),
  content: jsonb("content").$type<TemplateContent>().notNull(),
  isDefault: boolean("is_default").notNull().default(false),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
