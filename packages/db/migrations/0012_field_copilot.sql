CREATE TABLE field_copilot_reports (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 job_id uuid NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
 author_subject text NOT NULL,
 submission_key text NOT NULL,
 notes text NOT NULL,
 billable_lines jsonb NOT NULL DEFAULT '[]'::jsonb,
 photos jsonb NOT NULL DEFAULT '[]'::jsonb,
 invoice_id uuid REFERENCES invoices(id) ON DELETE SET NULL,
 confirmed_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (tenant_id,job_id,author_subject,submission_key)
);
--> statement-breakpoint
CREATE INDEX field_copilot_job_idx ON field_copilot_reports(tenant_id,job_id,confirmed_at DESC);
