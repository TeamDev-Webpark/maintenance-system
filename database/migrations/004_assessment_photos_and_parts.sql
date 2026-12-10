-- Select the target schema before running this migration.
CREATE TABLE IF NOT EXISTS trial_part_catalog (
    part_id VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    name VARCHAR(255) NOT NULL,
    unit VARCHAR(32) NOT NULL,
    starting_stock INT UNSIGNED NOT NULL,
    PRIMARY KEY (part_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

-- Small trial catalog from the existing Maintenance sample data.
INSERT INTO trial_part_catalog (part_id, name, unit, starting_stock) VALUES
    ('1170', 'AD-402-04 auto drain 1/2 นิ้ว -SMC', 'PCS', 1),
    ('867', 'AD-48 auto drain for AF/AW40,50,60', 'PCS', 1),
    ('868', 'AD-48-A auto drain New model -SMC', 'PCS', 6),
    ('1635', 'AF-40-F04-A AIR FILTER', 'PCS', 4)
ON DUPLICATE KEY UPDATE part_id = trial_part_catalog.part_id;

CREATE TABLE IF NOT EXISTS trial_part_stock (
    organization_id BIGINT UNSIGNED NOT NULL,
    part_id VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    stock INT UNSIGNED NOT NULL,
    PRIMARY KEY (organization_id, part_id),
    CONSTRAINT fk_trial_stock_org FOREIGN KEY (organization_id) REFERENCES organizations (id),
    CONSTRAINT fk_trial_stock_part FOREIGN KEY (part_id) REFERENCES trial_part_catalog (part_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS trial_work_order_parts (
    work_order_id BIGINT UNSIGNED NOT NULL,
    part_id VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    quantity INT UNSIGNED NOT NULL,
    PRIMARY KEY (work_order_id, part_id),
    CONSTRAINT ck_trial_part_quantity CHECK (quantity > 0),
    CONSTRAINT fk_trial_order_part_order FOREIGN KEY (work_order_id) REFERENCES work_orders (id),
    CONSTRAINT fk_trial_order_part_catalog FOREIGN KEY (part_id) REFERENCES trial_part_catalog (part_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE IF NOT EXISTS trial_assessment_photos (
    work_order_id BIGINT UNSIGNED NOT NULL,
    photo_id CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    name VARCHAR(255) NOT NULL,
    mime_type ENUM('image/jpeg', 'image/png', 'image/webp') NOT NULL,
    content_sha256 BINARY(32) NOT NULL,
    content MEDIUMBLOB NOT NULL,
    uploaded_at DATETIME(6) NOT NULL DEFAULT (UTC_TIMESTAMP(6)),
    PRIMARY KEY (work_order_id, photo_id),
    CONSTRAINT fk_trial_assessment_photo_order FOREIGN KEY (work_order_id) REFERENCES work_orders (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
