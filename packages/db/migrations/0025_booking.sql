CREATE UNIQUE INDEX visit_invitation_scope ON visit_invitations(tenant_id,id);
--> statement-breakpoint
CREATE UNIQUE INDEX booking_job_scope ON jobs(tenant_id,id);
--> statement-breakpoint
CREATE TABLE visit_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES tenants(id),
 invitation_id uuid NOT NULL UNIQUE, intake jsonb NOT NULL, zone text NOT NULL,
 status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','declined','canceled','completed')),
 version integer NOT NULL DEFAULT 1, appointment_version integer NOT NULL DEFAULT 0,
 job_id uuid, starts_at timestamptz, ends_at timestamptz, crew jsonb NOT NULL DEFAULT '[]',
 created_at timestamptz NOT NULL DEFAULT now(), reason text,
 UNIQUE(tenant_id,id), FOREIGN KEY(tenant_id,invitation_id) REFERENCES visit_invitations(tenant_id,id),
 FOREIGN KEY(tenant_id,job_id) REFERENCES jobs(tenant_id,id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX booking_active_job ON visit_requests(tenant_id,job_id) WHERE status='confirmed';
--> statement-breakpoint
CREATE INDEX booking_queue ON visit_requests(tenant_id,created_at DESC,id);
--> statement-breakpoint
ALTER TABLE appointments ADD COLUMN booking_id uuid, ADD FOREIGN KEY(tenant_id,booking_id) REFERENCES visit_requests(tenant_id,id);
--> statement-breakpoint
CREATE INDEX booking_appointments ON appointments(tenant_id,booking_id);
--> statement-breakpoint
CREATE TABLE booking_access (
 digest text PRIMARY KEY, tenant_id uuid NOT NULL, request_id uuid NOT NULL, appointment_version integer NOT NULL,
 expires_at timestamptz NOT NULL DEFAULT (statement_timestamp()+interval '24 hours'), revoked_at timestamptz,
 FOREIGN KEY(tenant_id,request_id) REFERENCES visit_requests(tenant_id,id)
);
--> statement-breakpoint
CREATE TABLE booking_changes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, request_id uuid NOT NULL,
 appointment_version integer NOT NULL, windows jsonb NOT NULL, status text NOT NULL DEFAULT 'pending',
 created_at timestamptz NOT NULL DEFAULT now(), FOREIGN KEY(tenant_id,request_id) REFERENCES visit_requests(tenant_id,id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX booking_open_change ON booking_changes(tenant_id,request_id) WHERE status='pending';
--> statement-breakpoint
CREATE TABLE booking_audit (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL REFERENCES tenants(id), request_id uuid,
 actor text NOT NULL, action text NOT NULL, denied boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(tenant_id,request_id) REFERENCES visit_requests(tenant_id,id)
);
--> statement-breakpoint
CREATE TABLE booking_outbox (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), tenant_id uuid NOT NULL, request_id uuid NOT NULL, version integer NOT NULL,
 event text NOT NULL, recipient text NOT NULL, body text NOT NULL, attempts integer NOT NULL DEFAULT 0,
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(tenant_id,request_id,version,event,recipient),
 FOREIGN KEY(tenant_id,request_id) REFERENCES visit_requests(tenant_id,id)
);
