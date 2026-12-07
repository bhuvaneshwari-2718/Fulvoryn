CREATE TABLE inventory_adjustment (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    warehouse_id BIGINT NOT NULL,
    sku VARCHAR(32) NOT NULL,
    actor_id BIGINT NOT NULL,
    previous_quantity INT NOT NULL,
    new_quantity INT NOT NULL,
    reason VARCHAR(255) NOT NULL,
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    FOREIGN KEY (warehouse_id, sku) REFERENCES inventory(warehouse_id, sku),
    FOREIGN KEY (actor_id) REFERENCES account(id),
    CHECK (previous_quantity >= 0 AND new_quantity >= 0 AND previous_quantity <> new_quantity)
);
