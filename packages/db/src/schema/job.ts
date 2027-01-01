import { pgTable, uuid, text, timestamp, boolean, date, uniqueIndex } from "drizzle-orm/pg-core";
import { tenants } from "./tenancy.js";
import { customers, properties } from "./customer.js";

export const jobs = pgTable("jobs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  customerId: uuid("customer_id")
    .notNull()
    .references(() => customers.id, { onDelete: "restrict" }),
  propertyId: uuid("property_id").references(() => properties.id, {
    onDelete: "restrict",
  }),
  status: text("status").notNull(),
  type: text("type").notNull(),
  predecessorJobId: uuid("predecessor_job_id"),
  legacyWorkOrderRef: text("legacy_work_order_ref"),
  legacyServiceDate: timestamp("legacy_service_date", { withTimezone: true }),
  legacyDescription: text("legacy_description"),
  legacyHistorical: boolean("legacy_historical").notNull().default(false),
  priority: text("priority").notNull().default("normal"),
  originalWorkOrderDate: date("original_work_order_date"),
  requestedCompletionDate: date("requested_completion_date"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, t=>[uniqueIndex("booking_job_scope").on(t.tenantId,t.id)]);

export const jobAssignments = pgTable("job_assignments", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  jobId: uuid("job_id")
    .notNull()
    .references(() => jobs.id, { onDelete: "cascade" }),
  technicianClerkUserId: text("technician_clerk_user_id").notNull(),
  active: boolean("active").notNull().default(true),
  scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const jobLinks = pgTable("job_links", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" }),
  predecessorJobId: uuid("predecessor_job_id")
    .notNull()
    .references(() => jobs.id, { onDelete: "cascade" }),
  successorJobId: uuid("successor_job_id")
    .notNull()
    .references(() => jobs.id, { onDelete: "cascade" }),
  linkType: text("link_type").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
