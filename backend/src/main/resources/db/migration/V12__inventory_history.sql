CREATE TABLE inventory_movement (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    warehouse_id BIGINT NOT NULL,
    sku VARCHAR(32) NOT NULL,
    movement_type VARCHAR(30) NOT NULL,
    reference_id VARCHAR(36),
    actor_id BIGINT NOT NULL,
    previous_on_hand INT NOT NULL,
    on_hand INT NOT NULL,
    previous_reserved INT NOT NULL,
    reserved INT NOT NULL,
    recorded_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    FOREIGN KEY (warehouse_id,sku) REFERENCES inventory(warehouse_id,sku),
    INDEX movements_by_stock (warehouse_id,sku,id)
);
CREATE TABLE low_stock_alert (
    warehouse_id BIGINT NOT NULL,
    sku VARCHAR(32) NOT NULL,
    opened_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    resolved_at TIMESTAMP(6),
    PRIMARY KEY (warehouse_id,sku),
    FOREIGN KEY (warehouse_id,sku) REFERENCES inventory(warehouse_id,sku)
);
INSERT INTO low_stock_alert (warehouse_id,sku)
SELECT warehouse_id,sku FROM inventory WHERE on_hand-reserved<=3;
