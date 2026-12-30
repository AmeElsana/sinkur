ALTER TABLE jobs ADD COLUMN legacy_work_order_ref text, ADD COLUMN legacy_service_date timestamptz, ADD COLUMN legacy_description text, ADD COLUMN legacy_historical boolean NOT NULL DEFAULT false;
--> statement-breakpoint
CREATE UNIQUE INDEX jobs_legacy_ref_idx ON jobs(tenant_id,customer_id,legacy_work_order_ref) WHERE legacy_work_order_ref IS NOT NULL;
--> statement-breakpoint
ALTER TABLE invoices ALTER COLUMN job_id DROP NOT NULL, ADD COLUMN legacy_invoice_ref text, ADD COLUMN legacy_invoice_date timestamptz, ADD COLUMN opening_paid_cents integer NOT NULL DEFAULT 0 CHECK(opening_paid_cents >= 0), ADD COLUMN currency text NOT NULL DEFAULT 'USD', ADD CONSTRAINT invoice_job_or_opening CHECK (job_id IS NOT NULL OR legacy_invoice_ref IS NOT NULL);
--> statement-breakpoint
CREATE UNIQUE INDEX invoice_legacy_ref_idx ON invoices(tenant_id,customer_id,legacy_invoice_ref) WHERE legacy_invoice_ref IS NOT NULL;
--> statement-breakpoint
ALTER TABLE email_documents DROP CONSTRAINT IF EXISTS email_documents_kind_check, ADD CONSTRAINT email_documents_kind_check CHECK(kind IN ('work_order','receipt','update','invoice','unknown')), ADD COLUMN invoice_ref text, ADD COLUMN balance_due_cents integer CHECK(balance_due_cents >= 0), ADD COLUMN document_date timestamptz, ADD COLUMN document_description text, ADD COLUMN invoice_status text, ADD COLUMN legacy_job_id uuid REFERENCES jobs(id) ON DELETE SET NULL, ADD COLUMN legacy_invoice_id uuid REFERENCES invoices(id) ON DELETE SET NULL;
