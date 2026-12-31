-- Phase 7: per-business security settings and a log of backups. Additive only.
CREATE TABLE IF NOT EXISTS security_settings (
  tenant_id uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  lan_enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS backup_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('backup', 'restore')),
  file_name text NOT NULL,
  sha256 text,
  bytes bigint,
  row_count integer,
  status text NOT NULL CHECK (status IN ('ok', 'failed')),
  error text,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS backup_runs_tenant_idx ON backup_runs (tenant_id, created_at DESC);
