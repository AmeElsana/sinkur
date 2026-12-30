CREATE TABLE job_costs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 job_id uuid NOT NULL REFERENCES jobs(id) ON DELETE RESTRICT, category text NOT NULL CHECK(category IN ('materials','labor','other')),
 description text NOT NULL, amount_cents integer NOT NULL CHECK(amount_cents>=0),
 minutes integer, hourly_rate_cents integer, receipt_id uuid REFERENCES email_documents(id) ON DELETE RESTRICT,
 version integer NOT NULL DEFAULT 1, voided_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK ((category='labor' AND minutes>0 AND hourly_rate_cents>=0 AND receipt_id IS NULL) OR (category<>'labor' AND minutes IS NULL AND hourly_rate_cents IS NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX job_cost_receipt_active_idx ON job_costs(tenant_id,receipt_id) WHERE receipt_id IS NOT NULL AND voided_at IS NULL;
--> statement-breakpoint
CREATE INDEX job_costs_tenant_job_idx ON job_costs(tenant_id,job_id);
--> statement-breakpoint
CREATE TABLE job_cost_audit (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 job_id uuid NOT NULL REFERENCES jobs(id) ON DELETE RESTRICT, entry_id uuid REFERENCES job_costs(id) ON DELETE RESTRICT,
 action text NOT NULL, actor_subject text NOT NULL, before_values jsonb, after_values jsonb, reason text NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX job_cost_audit_tenant_job_idx ON job_cost_audit(tenant_id,job_id);
--> statement-breakpoint
CREATE TABLE job_cost_coverage (
 job_id uuid PRIMARY KEY REFERENCES jobs(id) ON DELETE CASCADE, tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 materials boolean NOT NULL DEFAULT false, labor boolean NOT NULL DEFAULT false, other boolean NOT NULL DEFAULT false, billing boolean NOT NULL DEFAULT false, billing_snapshot text NOT NULL,
 confirmed_at timestamptz NOT NULL DEFAULT now(), confirmed_by text NOT NULL
);
