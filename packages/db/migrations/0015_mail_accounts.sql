CREATE TABLE mail_accounts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 provider text NOT NULL CHECK (provider IN ('gmail','microsoft','imap','fixture')),
 address text NOT NULL,
 display_name text,
 status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','needs_reauth','disconnected')),
 credential_ref text,
 imap_host text, imap_port integer,
 history_target_days integer NOT NULL DEFAULT 90 CHECK (history_target_days IN (7,30,90,0)),
 checkpoint jsonb NOT NULL DEFAULT '{}'::jsonb,
 sync_interval_seconds integer NOT NULL DEFAULT 300 CHECK (sync_interval_seconds BETWEEN 60 AND 86400),
 lease_until timestamptz,
 last_sync_at timestamptz, last_success_at timestamptz,
 next_sync_at timestamptz NOT NULL DEFAULT now(),
 last_error text,
 consecutive_failures integer NOT NULL DEFAULT 0,
 messages_synced integer NOT NULL DEFAULT 0,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX mail_accounts_tenant_provider_address ON mail_accounts(tenant_id, provider, address);
--> statement-breakpoint
CREATE INDEX mail_accounts_due_idx ON mail_accounts(next_sync_at) WHERE status = 'active';
--> statement-breakpoint
CREATE TABLE mail_sync_runs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 account_id uuid NOT NULL REFERENCES mail_accounts(id) ON DELETE CASCADE,
 trigger text NOT NULL CHECK (trigger IN ('schedule','manual','connect')),
 status text NOT NULL CHECK (status IN ('running','succeeded','failed','rate_limited','needs_reauth')),
 stage_days integer, added integer NOT NULL DEFAULT 0, duplicates integer NOT NULL DEFAULT 0, skipped integer NOT NULL DEFAULT 0,
 error text, started_at timestamptz NOT NULL DEFAULT now(), finished_at timestamptz
);
--> statement-breakpoint
CREATE INDEX mail_sync_runs_account_idx ON mail_sync_runs(tenant_id, account_id, started_at DESC);
--> statement-breakpoint
ALTER TABLE mailbox_messages ADD COLUMN account_id uuid REFERENCES mail_accounts(id) ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE mailbox_messages ADD COLUMN duplicate_of_id uuid REFERENCES mailbox_messages(id) ON DELETE SET NULL;
--> statement-breakpoint
CREATE INDEX mailbox_messages_tenant_message_id_idx ON mailbox_messages(tenant_id, message_id) WHERE message_id IS NOT NULL;
