CREATE TABLE event_outbox (
    id CHAR(36) PRIMARY KEY,
    order_id CHAR(36) NOT NULL,
    event_type VARCHAR(40) NOT NULL,
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    published_at TIMESTAMP(6),
    FOREIGN KEY (order_id) REFERENCES customer_order(id),
    INDEX pending_event (published_at, created_at, id)
);

CREATE TABLE processed_event (
    id CHAR(36) PRIMARY KEY,
    order_id CHAR(36) NOT NULL,
    event_type VARCHAR(40) NOT NULL,
    consumed_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    FOREIGN KEY (order_id) REFERENCES customer_order(id)
);
