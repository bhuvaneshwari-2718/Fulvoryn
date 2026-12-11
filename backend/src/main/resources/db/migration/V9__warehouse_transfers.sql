CREATE TABLE stock_transfer (
    id CHAR(36) PRIMARY KEY,
    source_id BIGINT NOT NULL,
    destination_id BIGINT NOT NULL,
    sku VARCHAR(32) NOT NULL,
    quantity INT NOT NULL CHECK (quantity > 0),
    dispatched_by BIGINT NOT NULL,
    dispatched_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    received_by BIGINT,
    received_at TIMESTAMP(6),
    FOREIGN KEY (source_id,sku) REFERENCES inventory(warehouse_id,sku),
    FOREIGN KEY (destination_id,sku) REFERENCES inventory(warehouse_id,sku),
    FOREIGN KEY (dispatched_by) REFERENCES account(id),
    FOREIGN KEY (received_by) REFERENCES account(id),
    CHECK (source_id <> destination_id),
    CHECK ((received_at IS NULL) = (received_by IS NULL)),
    INDEX transfer_source (source_id,dispatched_at),
    INDEX transfer_destination (destination_id,dispatched_at)
);
