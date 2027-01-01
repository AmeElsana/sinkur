import { pgTable, uuid, text, timestamp, jsonb, integer } from "drizzle-orm/pg-core";
import { tenants } from "./tenancy.js";

export type MailCheckpoint = {
  /** Days of history whose window has been fully listed (7, 30, 90, or 0 for everything). */
  completedDays?: number;
  /** Window currently being listed: [from, to) as ISO strings; to=null means now. */
  window?: { days: number; from: string; to: string | null; cursor: string | null } | null;
  /** Provider token for new-mail polling (Gmail historyId, Graph deltaLink, IMAP uid map). */
  incremental?: string | null;
  incrementalCursor?: string | null;
  startedAt?: string;
};

export const mailAccounts = pgTable("mail_accounts", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  provider: text("provider").notNull(),
  address: text("address").notNull(),
  displayName: text("display_name"),
  status: text("status").notNull().default("active"),
  credentialRef: text("credential_ref"),
  imapHost: text("imap_host"),
  imapPort: integer("imap_port"),
  historyTargetDays: integer("history_target_days").notNull().default(90),
  checkpoint: jsonb("checkpoint").$type<MailCheckpoint>().notNull().default({}),
  syncIntervalSeconds: integer("sync_interval_seconds").notNull().default(300),
  leaseUntil: timestamp("lease_until", { withTimezone: true }),
  lastSyncAt: timestamp("last_sync_at", { withTimezone: true }),
  lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
  nextSyncAt: timestamp("next_sync_at", { withTimezone: true }).notNull().defaultNow(),
  lastError: text("last_error"),
  consecutiveFailures: integer("consecutive_failures").notNull().default(0),
  messagesSynced: integer("messages_synced").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const mailSyncRuns = pgTable("mail_sync_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  accountId: uuid("account_id").notNull().references(() => mailAccounts.id, { onDelete: "cascade" }),
  trigger: text("trigger").notNull(),
  status: text("status").notNull(),
  stageDays: integer("stage_days"),
  added: integer("added").notNull().default(0),
  duplicates: integer("duplicates").notNull().default(0),
  skipped: integer("skipped").notNull().default(0),
  error: text("error"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
});
