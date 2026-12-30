CREATE TABLE mailbox_messages (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 mailbox_address text NOT NULL,
 mail_key text NOT NULL,
 message_id text,
 thread_refs jsonb NOT NULL DEFAULT '[]'::jsonb,
 subject text NOT NULL,
 sender_email text,
 sender_name text,
 recipients jsonb NOT NULL DEFAULT '[]'::jsonb,
 sent_at timestamptz,
 body text NOT NULL,
 source_folder text NOT NULL,
 attachment_names jsonb NOT NULL DEFAULT '[]'::jsonb,
 published_job_id uuid REFERENCES jobs(id) ON DELETE SET NULL,
 imported_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(tenant_id,mailbox_address,mail_key)
);
--> statement-breakpoint
CREATE INDEX mailbox_messages_tenant_account_idx ON mailbox_messages(tenant_id,mailbox_address);
--> statement-breakpoint
CREATE TABLE mailbox_scan_runs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 mailbox_address text NOT NULL,
 status text NOT NULL,
 current_folder text,
 folders_total integer NOT NULL DEFAULT 0,
 folders_done integer NOT NULL DEFAULT 0,
 scanned integer NOT NULL DEFAULT 0,
 added integer NOT NULL DEFAULT 0,
 duplicates integer NOT NULL DEFAULT 0,
 skipped integer NOT NULL DEFAULT 0,
 errors jsonb NOT NULL DEFAULT '[]'::jsonb,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX mailbox_scans_tenant_idx ON mailbox_scan_runs(tenant_id,created_at DESC);
