import { pgTable, uuid, text, timestamp, jsonb, integer } from "drizzle-orm/pg-core";
import { tenants } from "./tenancy.js";

export const businessProfiles = pgTable("business_profiles", {
  tenantId: uuid("tenant_id").primaryKey().references(() => tenants.id, { onDelete: "cascade" }),
  businessName: text("business_name").notNull(),
  trades: jsonb("trades").$type<string[]>().notNull().default([]),
  teamSize: text("team_size").notNull(),
  phone: text("phone"),
  email: text("email"),
  serviceArea: text("service_area"),
  emailSetup: text("email_setup").notNull().default("later"),
  proposalThresholdCents: integer("proposal_threshold_cents"),
  proposalThresholdMode: text("proposal_threshold_mode").notNull().default("off"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
