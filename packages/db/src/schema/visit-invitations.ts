import { sql } from "drizzle-orm";
import { boolean, check, index, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { tenants } from "./tenancy.js";

const owner = () => uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" });

export const visitInvitations = pgTable("visit_invitations", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: owner(),
  issuer: text("issuer").notNull(),
  digest: text("digest").notNull().unique(),
  purpose: text("purpose").notNull().default("visit_request"),
  issuedAt: timestamp("issued_at", { withTimezone: true }).notNull().default(sql`statement_timestamp()`),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull().default(sql`statement_timestamp() + interval '24 hours'`),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
}, t => [
  index("visit_invitations_owner").on(t.tenantId, t.id),
  uniqueIndex("visit_invitation_scope").on(t.tenantId,t.id),
  check("visit_invitations_purpose_check", sql`${t.purpose} = 'visit_request'`),
]);

export const visitInvitationAudit = pgTable("visit_invitation_audit", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: owner(),
  actor: text("actor").notNull(),
  action: text("action").notNull(),
  denied: boolean("denied").notNull(),
  invitationId: uuid("invitation_id"),
  recordedAt: timestamp("recorded_at", { withTimezone: true }).notNull().default(sql`statement_timestamp()`),
}, t => [
  index("visit_audit_history").on(t.tenantId, t.recordedAt),
  check("visit_invitation_audit_action_check", sql`${t.action} in ('issue','list','revoke')`),
]);
