CREATE TABLE extracted_records (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 source_type text NOT NULL CHECK (source_type IN ('message','document')),
 source_id uuid NOT NULL,
 source_fingerprint text NOT NULL,
 content_fingerprint text NOT NULL,
 sender_email text,
 classification text NOT NULL CHECK (classification IN ('business','personal','marketing')),
 kind text NOT NULL,
 data jsonb NOT NULL,
 corrections jsonb NOT NULL DEFAULT '{}'::jsonb,
 work_order_number text,
 building_key text,
 unit_key text,
 priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('emergency','high','normal')),
 score integer NOT NULL DEFAULT 0,
 status text NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review','accepted','rejected','ignored','duplicate','superseded')),
 duplicate_of_id uuid REFERENCES extracted_records(id) ON DELETE SET NULL,
 revision_of_id uuid REFERENCES extracted_records(id) ON DELETE SET NULL,
 revision integer NOT NULL DEFAULT 1,
 job_id uuid REFERENCES jobs(id) ON DELETE SET NULL,
 customer_id uuid REFERENCES customers(id) ON DELETE SET NULL,
 property_id uuid REFERENCES properties(id) ON DELETE SET NULL,
 received_at timestamptz,
 reviewed_at timestamptz, reviewed_by text,
 version integer NOT NULL DEFAULT 1,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE UNIQUE INDEX extracted_records_source_unique ON extracted_records(tenant_id, source_fingerprint);
--> statement-breakpoint
CREATE INDEX extracted_records_status_idx ON extracted_records(tenant_id, status, priority);
--> statement-breakpoint
CREATE INDEX extracted_records_wo_idx ON extracted_records(tenant_id, work_order_number) WHERE work_order_number IS NOT NULL;
--> statement-breakpoint
CREATE INDEX extracted_records_unit_idx ON extracted_records(tenant_id, unit_key) WHERE unit_key IS NOT NULL;
--> statement-breakpoint
ALTER TABLE properties ADD COLUMN unit text;
--> statement-breakpoint
ALTER TABLE properties ADD COLUMN building_key text;
--> statement-breakpoint
ALTER TABLE properties ADD COLUMN unit_key text;
--> statement-breakpoint
CREATE INDEX properties_unit_key_idx ON properties(tenant_id, unit_key) WHERE unit_key IS NOT NULL;
--> statement-breakpoint
CREATE TABLE extraction_rules (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 match_type text NOT NULL CHECK (match_type IN ('sender_email','sender_domain')),
 match_value text NOT NULL,
 action jsonb NOT NULL,
 created_by text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 revoked_at timestamptz
);
--> statement-breakpoint
CREATE UNIQUE INDEX extraction_rules_active_unique ON extraction_rules(tenant_id, match_type, match_value) WHERE revoked_at IS NULL;
