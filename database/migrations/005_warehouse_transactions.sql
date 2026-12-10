-- Select the target schema before running this migration.
CREATE TABLE IF NOT EXISTS trial_warehouse_transactions (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    part_id VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    movement_type ENUM('issue', 'receive') NOT NULL,
    quantity INT UNSIGNED NOT NULL,
    note VARCHAR(500) NOT NULL,
    work_order_id BIGINT UNSIGNED NULL,
    actor VARCHAR(254) NOT NULL,
    idempotency_key VARBINARY(64) NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT (UTC_TIMESTAMP(6)),
    PRIMARY KEY (id),
    UNIQUE KEY uq_trial_warehouse_idempotency (organization_id, idempotency_key),
    KEY ix_trial_warehouse_org_time (organization_id, created_at, id),
    CONSTRAINT ck_trial_warehouse_quantity CHECK (quantity > 0),
    CONSTRAINT fk_trial_warehouse_org FOREIGN KEY (organization_id) REFERENCES organizations (id),
    CONSTRAINT fk_trial_warehouse_part FOREIGN KEY (part_id) REFERENCES trial_part_catalog (part_id),
    CONSTRAINT fk_trial_warehouse_order FOREIGN KEY (work_order_id) REFERENCES work_orders (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
