CREATE TABLE stock_alert_event (
    id CHAR(36) PRIMARY KEY,
    warehouse_id BIGINT NOT NULL,
    sku VARCHAR(32) NOT NULL,
    event_type VARCHAR(16) NOT NULL CHECK (event_type IN ('OPENED','RESOLVED')),
    available INT NOT NULL CHECK (available >= 0),
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    published_at TIMESTAMP(6),
    consumed_at TIMESTAMP(6),
    FOREIGN KEY (warehouse_id,sku) REFERENCES inventory(warehouse_id,sku),
    INDEX stock_events_pending (published_at,created_at)
);

CREATE TABLE event_dead_letter (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    topic VARCHAR(100) NOT NULL,
    kafka_partition INT NOT NULL,
    kafka_offset BIGINT NOT NULL,
    payload TEXT,
    failure_type VARCHAR(255),
    received_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    replayed_by BIGINT,
    replayed_at TIMESTAMP(6),
    UNIQUE (topic,kafka_partition,kafka_offset),
    FOREIGN KEY (replayed_by) REFERENCES account(id)
);
