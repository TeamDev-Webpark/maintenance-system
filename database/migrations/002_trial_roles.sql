-- Select the target schema before running this migration.
-- If email duplicates exist, resolve them before adding the unique index.
ALTER TABLE organizations ADD UNIQUE KEY uq_organizations_email (email);

ALTER TABLE trial_sessions
    ADD COLUMN role ENUM('requester', 'technician', 'admin', 'pm', 'executive') NULL;
