-- Phase 5: operations. Additive only.
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS priority text NOT NULL DEFAULT 'normal';
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS original_work_order_date date;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS requested_completion_date date;
ALTER TABLE jobs ADD CONSTRAINT jobs_priority_check CHECK (priority IN ('emergency', 'high', 'normal', 'low'));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  job_id uuid REFERENCES jobs(id) ON DELETE CASCADE,
  property_id uuid REFERENCES properties(id) ON DELETE SET NULL,
  title text NOT NULL CHECK (length(title) BETWEEN 1 AND 300),
  notes text,
  due_on date,
  assignee_clerk_user_id text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done')),
  completed_at timestamptz,
  completed_by text,
  -- source_key makes system-created tasks idempotent: a completed task is never recreated by a later sync.
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'record', 'system')),
  source_key text,
  created_by text NOT NULL,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS tasks_source_key_uq ON tasks (tenant_id, source_key) WHERE source_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS tasks_open_idx ON tasks (tenant_id, status, due_on);
CREATE INDEX IF NOT EXISTS tasks_job_idx ON tasks (tenant_id, job_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  job_id uuid NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  technician_clerk_user_id text,
  kind text NOT NULL DEFAULT 'visit' CHECK (kind IN ('visit', 'estimate', 'inspection', 'follow_up', 'delivery')),
  status text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'confirmed', 'done', 'canceled')),
  notes text,
  created_by text NOT NULL,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at AND ends_at - starts_at <= interval '14 days')
);
CREATE INDEX IF NOT EXISTS appointments_range_idx ON appointments (tenant_id, starts_at);
CREATE INDEX IF NOT EXISTS appointments_job_idx ON appointments (tenant_id, job_id);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS saved_views (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  owner_clerk_user_id text NOT NULL,
  scope text NOT NULL CHECK (scope IN ('jobs')),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  filters jsonb NOT NULL DEFAULT '{}'::jsonb,
  layout text NOT NULL DEFAULT 'list' CHECK (layout IN ('list', 'tile', 'kanban')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, owner_clerk_user_id, scope, name)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS user_preferences (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  clerk_user_id text NOT NULL,
  today_modules jsonb,
  briefing_dismissed_on date,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, clerk_user_id)
);
