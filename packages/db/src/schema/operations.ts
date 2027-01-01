import { pgTable, uuid, text, timestamp, date, integer, jsonb, primaryKey } from "drizzle-orm/pg-core";
import { tenants } from "./tenancy.js";
import { properties } from "./customer.js";
import { jobs } from "./job.js";
import { visitRequests } from "./booking.js";
import { foreignKey, index } from "drizzle-orm/pg-core";

export const tasks = pgTable("tasks", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  jobId: uuid("job_id").references(() => jobs.id, { onDelete: "cascade" }),
  propertyId: uuid("property_id").references(() => properties.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  notes: text("notes"),
  dueOn: date("due_on"),
  assigneeClerkUserId: text("assignee_clerk_user_id"),
  status: text("status").notNull().default("open"),
  completedAt: timestamp("completed_at", { withTimezone: true }),
  completedBy: text("completed_by"),
  source: text("source").notNull().default("manual"),
  sourceKey: text("source_key"),
  createdBy: text("created_by").notNull(),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const appointments = pgTable("appointments", {
  bookingId: uuid("booking_id"),
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  jobId: uuid("job_id").notNull().references(() => jobs.id, { onDelete: "cascade" }),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  technicianClerkUserId: text("technician_clerk_user_id"),
  kind: text("kind").notNull().default("visit"),
  status: text("status").notNull().default("planned"),
  notes: text("notes"),
  createdBy: text("created_by").notNull(),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
},t=>[
  foreignKey({columns:[t.tenantId,t.bookingId],foreignColumns:[visitRequests.tenantId,visitRequests.id]}),
  index("booking_appointments").on(t.tenantId,t.bookingId),
]);

export const savedViews = pgTable("saved_views", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  ownerClerkUserId: text("owner_clerk_user_id").notNull(),
  scope: text("scope").notNull(),
  name: text("name").notNull(),
  filters: jsonb("filters").$type<Record<string, string>>().notNull().default({}),
  layout: text("layout").notNull().default("list"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const userPreferences = pgTable("user_preferences", {
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  clerkUserId: text("clerk_user_id").notNull(),
  todayModules: jsonb("today_modules").$type<{ id: string; hidden?: boolean }[]>(),
  briefingDismissedOn: date("briefing_dismissed_on"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({ pk: primaryKey({ columns: [t.tenantId, t.clerkUserId] }) }));
