-- Agreement billing creates invoices that belong to an agreement rather than a single job. Widens (never narrows)
-- the existing rule that every invoice has a job or an imported reference.
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS agreement_id uuid REFERENCES agreements(id) ON DELETE SET NULL;
ALTER TABLE invoices DROP CONSTRAINT IF EXISTS invoice_job_or_opening;
ALTER TABLE invoices ADD CONSTRAINT invoice_job_or_opening CHECK (job_id IS NOT NULL OR legacy_invoice_ref IS NOT NULL OR agreement_id IS NOT NULL);
