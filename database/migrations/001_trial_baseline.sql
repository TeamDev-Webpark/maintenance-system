-- Select the target schema in your SQL client before running this file.
-- Run as a migration administrator. The application account only needs DML.
-- All DATETIME values represent UTC. Supply lifecycle timestamps from the API.
-- MySQL commits DDL per statement. On failure, inspect the schema before retrying.

CREATE TABLE IF NOT EXISTS organizations (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    name VARCHAR(200) NOT NULL,
    email VARCHAR(254) COLLATE utf8mb4_0900_as_ci NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT (UTC_TIMESTAMP(6)),
    PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS trial_keys (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    key_hash BINARY(32) NOT NULL,
    issued_at DATETIME(6) NOT NULL DEFAULT (UTC_TIMESTAMP(6)),
    activated_at DATETIME(6) NULL,
    expires_at DATETIME(6) NULL,
    paused_at DATETIME(6) NULL,
    paused_remaining_ms BIGINT UNSIGNED NULL,
    revoked_at DATETIME(6) NULL,
    -- A paused or expired key still occupies the slot until explicitly replaced.
    current_organization_id BIGINT UNSIGNED GENERATED ALWAYS AS (
        CASE WHEN revoked_at IS NULL THEN organization_id ELSE NULL END
    ) STORED,
    PRIMARY KEY (id),
    UNIQUE KEY uq_trial_key_hash (key_hash),
    UNIQUE KEY uq_current_key_per_org (current_organization_id),
    CONSTRAINT fk_trial_key_org FOREIGN KEY (organization_id) REFERENCES organizations (id),
    CONSTRAINT ck_trial_activation CHECK (
        (activated_at IS NULL AND expires_at IS NULL)
        OR (activated_at IS NOT NULL AND expires_at IS NOT NULL AND expires_at >= activated_at)
    ),
    CONSTRAINT ck_trial_pause CHECK (
        paused_remaining_ms IS NULL OR (paused_at IS NOT NULL AND activated_at IS NOT NULL)
    )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS trial_sessions (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    trial_key_id BIGINT UNSIGNED NOT NULL,
    token_hash BINARY(32) NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT (UTC_TIMESTAMP(6)),
    revoked_at DATETIME(6) NULL,
    current_trial_key_id BIGINT UNSIGNED GENERATED ALWAYS AS (
        CASE WHEN revoked_at IS NULL THEN trial_key_id ELSE NULL END
    ) STORED,
    PRIMARY KEY (id),
    UNIQUE KEY uq_trial_session_token (token_hash),
    UNIQUE KEY uq_current_session_per_key (current_trial_key_id),
    CONSTRAINT fk_trial_session_key FOREIGN KEY (trial_key_id) REFERENCES trial_keys (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS trial_events (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    trial_key_id BIGINT UNSIGNED NOT NULL,
    event_type ENUM('issued', 'activated', 'signed_in', 'transferred', 'signed_out',
                    'paused', 'resumed', 'renewed', 'revoked') NOT NULL,
    actor VARCHAR(254) NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT (UTC_TIMESTAMP(6)),
    PRIMARY KEY (id),
    KEY ix_trial_events_key_time (trial_key_id, created_at, id),
    CONSTRAINT fk_trial_event_key FOREIGN KEY (trial_key_id) REFERENCES trial_keys (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS work_orders (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    organization_id BIGINT UNSIGNED NOT NULL,
    request_id VARCHAR(64) COLLATE utf8mb4_0900_as_cs NOT NULL,
    idempotency_key VARBINARY(128) NOT NULL,
    asset_id VARCHAR(128) NULL,
    asset_name VARCHAR(255) NOT NULL,
    asset_location VARCHAR(255) NOT NULL,
    issue_summary TEXT NOT NULL,
    request_details JSON NULL,
    priority ENUM('critical', 'high', 'medium', 'low') NOT NULL,
    category VARCHAR(64) NOT NULL,
    status ENUM('open', 'assess', 'waiting', 'doing', 'done', 'qc1', 'qc2', 'complete')
        NOT NULL DEFAULT 'open',
    sub_status VARCHAR(64) NOT NULL DEFAULT 'reported',
    reported_by VARCHAR(254) NOT NULL,
    assigned_to VARCHAR(128) NULL,
    created_at DATETIME(6) NOT NULL DEFAULT (UTC_TIMESTAMP(6)),
    updated_at DATETIME(6) NOT NULL DEFAULT (UTC_TIMESTAMP(6)),
    PRIMARY KEY (id),
    UNIQUE KEY uq_work_order_reference (organization_id, request_id),
    UNIQUE KEY uq_work_order_idempotency (organization_id, idempotency_key),
    KEY ix_work_orders_org_time (organization_id, created_at, id),
    CONSTRAINT fk_work_order_org FOREIGN KEY (organization_id) REFERENCES organizations (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS work_order_events (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    work_order_id BIGINT UNSIGNED NOT NULL,
    actor VARCHAR(254) NOT NULL,
    event_type ENUM('created', 'assigned', 'status_changed', 'edited') NOT NULL,
    changes JSON NULL,
    created_at DATETIME(6) NOT NULL DEFAULT (UTC_TIMESTAMP(6)),
    PRIMARY KEY (id),
    KEY ix_work_order_events_order_time (work_order_id, created_at, id),
    CONSTRAINT fk_work_order_event_order FOREIGN KEY (work_order_id) REFERENCES work_orders (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- API transaction contract:
-- Lock the organization row (SELECT ... FOR UPDATE) first for key lifecycle,
-- activations, transfers and work-order mutations. Recheck key and session
-- under that lock. Revoke previous sessions before inserting a replacement.
-- Write the work order and its event together; set updated_at to UTC_TIMESTAMP(6).
-- Scope work-order access to the organization obtained from the validated session.
