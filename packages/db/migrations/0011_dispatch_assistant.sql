CREATE TABLE dispatch_technician_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  technician_clerk_user_id text NOT NULL,
  display_name text NOT NULL,
  skills jsonb NOT NULL DEFAULT '[]'::jsonb,
  service_postals jsonb NOT NULL DEFAULT '[]'::jsonb,
  service_cities jsonb NOT NULL DEFAULT '[]'::jsonb,
  dispatchable boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, technician_clerk_user_id)
);
--> statement-breakpoint
CREATE TABLE dispatch_job_requirements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  job_id uuid NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  required_skills jsonb NOT NULL DEFAULT '[]'::jsonb,
  urgency text NOT NULL DEFAULT 'normal',
  duration_minutes integer,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, job_id),
  CHECK (urgency IN ('normal','priority','urgent')),
  CHECK (duration_minutes IS NULL OR (duration_minutes BETWEEN 15 AND 1440))
);
