CREATE TABLE visit_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  issuer text NOT NULL,
  digest text NOT NULL UNIQUE,
  purpose text NOT NULL DEFAULT 'visit_request' CHECK (purpose = 'visit_request'),
  issued_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  expires_at timestamptz NOT NULL DEFAULT (statement_timestamp() + interval '24 hours'),
  revoked_at timestamptz
);
--> statement-breakpoint
CREATE INDEX visit_invitations_owner ON visit_invitations (tenant_id, id);
--> statement-breakpoint
CREATE TABLE visit_invitation_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  actor text NOT NULL,
  action text NOT NULL CHECK (action IN ('issue','list','revoke')),
  denied boolean NOT NULL,
  invitation_id uuid,
  recorded_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
--> statement-breakpoint
CREATE INDEX visit_audit_history ON visit_invitation_audit (tenant_id, recorded_at);
