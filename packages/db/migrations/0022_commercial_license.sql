-- Phase 8: the commercial license for this installation. Kept apart from business records and left out of backups.
CREATE TABLE IF NOT EXISTS commercial_license (
  tenant_id uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  installation_id uuid NOT NULL DEFAULT gen_random_uuid(),
  token text,
  account_email text,
  trial_started_at timestamptz NOT NULL DEFAULT now(),
  last_checked_at timestamptz,
  last_check_error text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
