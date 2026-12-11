CREATE TABLE checkout_reservation (
    order_id CHAR(36) NOT NULL,
    warehouse_id BIGINT NOT NULL,
    sku VARCHAR(32) NOT NULL,
    quantity INT NOT NULL CHECK (quantity > 0),
    estimated_days INT NOT NULL CHECK (estimated_days > 0),
    PRIMARY KEY (order_id,warehouse_id,sku),
    FOREIGN KEY (order_id) REFERENCES customer_order(id),
    FOREIGN KEY (warehouse_id,sku) REFERENCES inventory(warehouse_id,sku)
);

CREATE TABLE payment_reconciliation (
    order_id CHAR(36) PRIMARY KEY,
    sandbox_outcome VARCHAR(16) NOT NULL CHECK (sandbox_outcome IN ('APPROVE','DECLINE','TIMEOUT')),
    ready_at TIMESTAMP(6),
    expires_at TIMESTAMP(6) NOT NULL,
    settled_at TIMESTAMP(6),
    FOREIGN KEY (order_id) REFERENCES customer_order(id),
    INDEX reconciliation_ready (settled_at,ready_at,order_id),
    INDEX reconciliation_expiry (settled_at,expires_at,order_id)
);
