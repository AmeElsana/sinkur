-- Phase 6: workforce and financial. Additive only.
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS number text;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS number_source text CHECK (number_source IN ('sequence', 'manual', 'imported'));
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS template_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS invoices_number_uq ON invoices (tenant_id, lower(number)) WHERE number IS NOT NULL;
-- Imported invoices keep their original number.
UPDATE invoices SET number = legacy_invoice_ref, number_source = 'imported'
  WHERE number IS NULL AND legacy_invoice_ref IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM invoices i2 WHERE i2.tenant_id = invoices.tenant_id AND lower(i2.legacy_invoice_ref) = lower(invoices.legacy_invoice_ref) AND i2.id < invoices.id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS invoice_numbering (
  tenant_id uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  prefix text NOT NULL DEFAULT '' CHECK (length(prefix) <= 12),
  next_number bigint NOT NULL DEFAULT 1001 CHECK (next_number > 0),
  padding integer NOT NULL DEFAULT 0 CHECK (padding BETWEEN 0 AND 10),
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
ALTER TABLE business_profiles ADD COLUMN IF NOT EXISTS proposal_threshold_cents integer CHECK (proposal_threshold_cents >= 0);
ALTER TABLE business_profiles ADD COLUMN IF NOT EXISTS proposal_threshold_mode text NOT NULL DEFAULT 'off' CHECK (proposal_threshold_mode IN ('off', 'warn', 'require'));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS staff_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('employee', 'subcontractor')),
  clerk_user_id text,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  company text,
  email text,
  phone text,
  trades jsonb NOT NULL DEFAULT '[]'::jsonb,
  specialties jsonb NOT NULL DEFAULT '[]'::jsonb,
  service_areas jsonb NOT NULL DEFAULT '[]'::jsonb,
  availability jsonb NOT NULL DEFAULT '{}'::jsonb,
  notes text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS staff_profiles_login_uq ON staff_profiles (tenant_id, clerk_user_id) WHERE clerk_user_id IS NOT NULL;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS agreements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  property_id uuid REFERENCES properties(id) ON DELETE SET NULL,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 160),
  scope text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'ended')),
  starts_on date NOT NULL,
  ends_on date,
  service_schedule jsonb NOT NULL,
  billing_schedule jsonb NOT NULL,
  billing_amount_cents integer NOT NULL DEFAULT 0 CHECK (billing_amount_cents >= 0),
  created_by text NOT NULL,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_on IS NULL OR ends_on >= starts_on)
);
-- Each occurrence produces at most one job or one draft invoice, however often generation runs.
CREATE TABLE IF NOT EXISTS agreement_occurrences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  agreement_id uuid NOT NULL REFERENCES agreements(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('service', 'billing')),
  due_on date NOT NULL,
  job_id uuid REFERENCES jobs(id) ON DELETE SET NULL,
  invoice_id uuid REFERENCES invoices(id) ON DELETE SET NULL,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (agreement_id, kind, due_on)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS document_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('invoice', 'proposal')),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  content jsonb NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS document_templates_default_uq ON document_templates (tenant_id, kind) WHERE is_default;
