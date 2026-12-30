ALTER TABLE tenants ADD COLUMN onboarding_completed_at timestamptz;
--> statement-breakpoint
ALTER TABLE email_documents ADD COLUMN client_name text, ADD COLUMN client_email text, ADD COLUMN client_phone text, ADD COLUMN customer_id uuid REFERENCES customers(id) ON DELETE SET NULL;
