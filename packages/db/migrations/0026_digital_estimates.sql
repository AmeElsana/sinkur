CREATE UNIQUE INDEX estimate_scope ON estimates(tenant_id,id);
CREATE TABLE digital_terms (
 tenant_id uuid NOT NULL, estimate_id uuid NOT NULL, version integer NOT NULL,
 revision integer NOT NULL DEFAULT 1, predecessor integer, state text NOT NULL,
 offer jsonb NOT NULL, deadline timestamptz NOT NULL,
 PRIMARY KEY(tenant_id,estimate_id,version),
 FOREIGN KEY(tenant_id,estimate_id) REFERENCES estimates(tenant_id,id)
);
CREATE UNIQUE INDEX digital_active ON digital_terms(estimate_id,state) WHERE state IN ('draft','sent','approved');
CREATE TABLE digital_access (
 tenant_id uuid NOT NULL, estimate_id uuid NOT NULL, version integer NOT NULL,
 digest text PRIMARY KEY, pin_hash text NOT NULL, attempts integer NOT NULL DEFAULT 0,
 expires_at timestamptz NOT NULL, revoked boolean NOT NULL DEFAULT false,
 FOREIGN KEY(tenant_id,estimate_id,version) REFERENCES digital_terms
);
CREATE TABLE digital_events (
 id bigserial PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES tenants(id), estimate_id uuid, version integer,
 actor text NOT NULL, action text NOT NULL, denied boolean DEFAULT false,
 evidence jsonb, effective_at timestamptz DEFAULT clock_timestamp(), recorded_at timestamptz DEFAULT clock_timestamp(),
 FOREIGN KEY(tenant_id,estimate_id,version) REFERENCES digital_terms
);
CREATE UNIQUE INDEX digital_decision ON digital_events(estimate_id,version) WHERE action IN ('approved','declined');
CREATE FUNCTION protect_digital_events() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Digital evidence is append-only'; END $$;
CREATE TRIGGER immutable_events BEFORE UPDATE OR DELETE ON digital_events FOR EACH ROW EXECUTE FUNCTION protect_digital_events();
