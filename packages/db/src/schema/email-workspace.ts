import { pgTable, uuid, text, integer, timestamp, uniqueIndex, index } from "drizzle-orm/pg-core";
import { jobs } from "./job.js";
import { invoices } from "./invoice.js";
import { customers } from "./customer.js";
import { tenants } from "./tenancy.js";
export const emailDocuments = pgTable("email_documents", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  clientName: text("client_name"),
  clientEmail: text("client_email"),
  clientPhone: text("client_phone"),
  customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
  invoiceRef: text("invoice_ref"),
  balanceDueCents: integer("balance_due_cents"),
  documentDate: timestamp("document_date", { withTimezone: true }),
  documentDescription: text("document_description"),
  invoiceStatus: text("invoice_status"),
  legacyJobId: uuid("legacy_job_id").references(() => jobs.id,{onDelete:"set null"}),
  legacyInvoiceId: uuid("legacy_invoice_id").references(() => invoices.id,{onDelete:"set null"}),
  fingerprint: text("fingerprint").notNull(),
  sourceName: text("source_name").notNull(),
  subject: text("subject").notNull(),
  sender: text("sender").notNull().default(""),
  excerpt: text("excerpt").notNull(),
  kind: text("kind").notNull(),
  orderRef: text("order_ref"),
  vendor: text("vendor"),
  amountCents: integer("amount_cents"),
  currency: text("currency"),
  progress: text("progress"),
  warning: text("warning"),
  sourceDate: timestamp("source_date", { withTimezone: true }),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  reviewedBy: text("reviewed_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("email_documents_tenant_fingerprint").on(t.tenantId,t.fingerprint), index("email_documents_tenant_created").on(t.tenantId,t.createdAt)]);
