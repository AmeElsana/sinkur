CREATE TABLE business_profiles (
 tenant_id uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
 business_name text NOT NULL CHECK (length(btrim(business_name)) BETWEEN 1 AND 180),
 trades jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(trades)='array'),
 team_size text NOT NULL CHECK (team_size IN ('solo','2-5','6-15','16-50','51+')),
 phone text, email text, service_area text,
 email_setup text NOT NULL DEFAULT 'later' CHECK (email_setup IN ('connect','later')),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
