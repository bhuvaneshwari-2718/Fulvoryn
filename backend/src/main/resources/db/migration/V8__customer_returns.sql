CREATE TABLE order_return (
    id CHAR(36) PRIMARY KEY,
    order_id CHAR(36) NOT NULL,
    sku VARCHAR(32) NOT NULL,
    quantity INT NOT NULL CHECK (quantity > 0),
    reason VARCHAR(255) NOT NULL,
    refund_amount DECIMAL(12,2) NOT NULL CHECK (refund_amount > 0),
    status VARCHAR(16) NOT NULL CHECK (status IN ('REQUESTED','REFUNDED','REJECTED')),
    requested_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    resolved_at TIMESTAMP(6),
    resolved_by BIGINT,
    FOREIGN KEY (order_id,sku) REFERENCES order_line(order_id,sku),
    FOREIGN KEY (resolved_by) REFERENCES account(id),
    INDEX return_order (order_id,sku,status),
    INDEX return_queue (status,requested_at)
);
