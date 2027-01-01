CREATE TABLE receipt_directions (
 tenant_id uuid PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
 instructions text NOT NULL
);
--> statement-breakpoint
CREATE TABLE bank_receipts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 reference text NOT NULL CHECK (btrim(reference) <> ''),
 received date NOT NULL,
 amount integer NOT NULL CHECK (amount > 0),
 source text NOT NULL,
 memo text NOT NULL,
 method text CHECK (method IN ('ach','wire','check','cash')),
 payer text,
 evidence uuid,
 state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','posted','reversed')),
 created_by text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 posted_by text, posted_at timestamptz, reversed_by text, reversed_at timestamptz, reason text,
 UNIQUE(tenant_id,id)
);
--> statement-breakpoint
CREATE UNIQUE INDEX receipt_reference_unique ON bank_receipts(tenant_id,lower(btrim(reference)));
--> statement-breakpoint
ALTER TABLE payments ADD COLUMN receipt_id uuid,
 ADD CONSTRAINT receipt_owner FOREIGN KEY(tenant_id,receipt_id) REFERENCES bank_receipts(tenant_id,id);
--> statement-breakpoint
CREATE UNIQUE INDEX receipt_invoice_unique ON payments(receipt_id,invoice_id) WHERE receipt_id IS NOT NULL;
