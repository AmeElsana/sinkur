CREATE TABLE email_documents (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 fingerprint text NOT NULL,
 source_name text NOT NULL,
 subject text NOT NULL,
 sender text NOT NULL DEFAULT '',
 excerpt text NOT NULL,
 kind text NOT NULL CHECK (kind IN ('work_order','receipt','update','unknown')),
 order_ref text,
 vendor text,
 amount_cents integer CHECK (amount_cents >= 0),
 currency text,
 progress text CHECK (progress IN ('not_started','in_progress','blocked','completed','canceled')),
 warning text,
 source_date timestamptz,
 reviewed_at timestamptz,
 reviewed_by text,
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(tenant_id,fingerprint)
);
--> statement-breakpoint
CREATE INDEX email_documents_tenant_created ON email_documents(tenant_id,created_at DESC);
