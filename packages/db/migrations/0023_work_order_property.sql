-- A single customer work order may cover several unit-level properties.
-- Keep unassigned legacy imports unique, too (NULL property_id).
CREATE UNIQUE INDEX jobs_work_order_property_idx
  ON jobs (tenant_id, customer_id, legacy_work_order_ref, property_id)
  NULLS NOT DISTINCT WHERE legacy_work_order_ref IS NOT NULL;
--> statement-breakpoint
DROP INDEX jobs_legacy_ref_idx;
