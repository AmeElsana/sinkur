import { pgTable, uuid, text, timestamp, integer, date } from "drizzle-orm/pg-core";
import { tenants } from "./tenancy.js";
import { jobs } from "./job.js";
import { customers } from "./customer.js";

export const invoices = pgTable("invoices", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  jobId: uuid("job_id")
    .references(() => jobs.id, { onDelete: "restrict" }),
  customerId: uuid("customer_id")
    .notNull()
    .references(() => customers.id, { onDelete: "restrict" }),
  status: text("status").notNull().default("draft"),
  legacyInvoiceRef: text("legacy_invoice_ref"),
  legacyInvoiceDate: timestamp("legacy_invoice_date", { withTimezone: true }),
  openingPaidCents: integer("opening_paid_cents").notNull().default(0),
  currency: text("currency").notNull().default("USD"),
  dueDate: date("due_date"),
  dueDateVerifiedAt: timestamp("due_date_verified_at", { withTimezone: true }),
  issuedAt: timestamp("issued_at", { withTimezone: true }),
  number: text("number"),
  numberSource: text("number_source"),
  templateId: uuid("template_id"),
  agreementId: uuid("agreement_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const invoiceLines = pgTable("invoice_lines", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  invoiceId: uuid("invoice_id")
    .notNull()
    .references(() => invoices.id, { onDelete: "cascade" }),
  description: text("description").notNull(),
  amountCents: integer("amount_cents").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});