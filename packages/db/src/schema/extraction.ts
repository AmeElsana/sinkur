import { pgTable, uuid, text, timestamp, jsonb, integer } from "drizzle-orm/pg-core";
import { tenants } from "./tenancy.js";
import { jobs } from "./job.js";
import { customers, properties } from "./customer.js";

export const extractedRecords = pgTable("extracted_records", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  sourceType: text("source_type").notNull(),
  sourceId: uuid("source_id").notNull(),
  sourceFingerprint: text("source_fingerprint").notNull(),
  contentFingerprint: text("content_fingerprint").notNull(),
  senderEmail: text("sender_email"),
  classification: text("classification").notNull(),
  kind: text("kind").notNull(),
  data: jsonb("data").$type<Record<string, unknown>>().notNull(),
  /** Manual corrections by field. They always win over extracted values and are never overwritten by sync. */
  corrections: jsonb("corrections").$type<Record<string, unknown>>().notNull().default({}),
  workOrderNumber: text("work_order_number"),
  buildingKey: text("building_key"),
  unitKey: text("unit_key"),
  priority: text("priority").notNull().default("normal"),
  score: integer("score").notNull().default(0),
  status: text("status").notNull().default("pending_review"),
  duplicateOfId: uuid("duplicate_of_id"),
  revisionOfId: uuid("revision_of_id"),
  revision: integer("revision").notNull().default(1),
  jobId: uuid("job_id").references(() => jobs.id, { onDelete: "set null" }),
  customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
  propertyId: uuid("property_id").references(() => properties.id, { onDelete: "set null" }),
  receivedAt: timestamp("received_at", { withTimezone: true }),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  reviewedBy: text("reviewed_by"),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const extractionRules = pgTable("extraction_rules", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  matchType: text("match_type").notNull(),
  matchValue: text("match_value").notNull(),
  action: jsonb("action").$type<{ classification?: "business" | "personal" | "marketing"; customerId?: string; ignore?: boolean }>().notNull(),
  createdBy: text("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
});
