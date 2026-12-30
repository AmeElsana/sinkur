ALTER TABLE invoices ADD COLUMN due_date date, ADD COLUMN due_date_verified_at timestamptz;
--> statement-breakpoint
ALTER TABLE estimates ADD COLUMN sent_at timestamptz, ADD COLUMN last_followed_up_at timestamptz;
