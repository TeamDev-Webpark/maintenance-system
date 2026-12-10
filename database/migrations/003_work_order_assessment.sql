-- Select the target schema before running this migration.
ALTER TABLE work_orders ADD COLUMN assessment_report JSON NULL;
