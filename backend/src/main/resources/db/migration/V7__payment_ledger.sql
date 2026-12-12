CREATE TABLE payment_transaction (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    order_id CHAR(36) NOT NULL,
    reference VARCHAR(70) NOT NULL UNIQUE,
    kind VARCHAR(16) NOT NULL CHECK (kind IN ('CHARGE','REFUND')),
    outcome VARCHAR(16) NOT NULL CHECK (outcome IN ('SUCCEEDED','DECLINED','TIMED_OUT')),
    amount DECIMAL(12,2) NOT NULL CHECK (amount > 0),
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    FOREIGN KEY (order_id) REFERENCES customer_order(id),
    INDEX payment_order (order_id,id)
);

-- Original checkout captured or declined synchronously. Keep those orders refundable
-- and retain the original checkout timestamp for the reconstructed ledger entry.
INSERT INTO payment_transaction (order_id, reference, kind, outcome, amount, created_at)
SELECT id, concat('legacy-charge-',id), 'CHARGE',
       IF(status='PAYMENT_FAILED','DECLINED','SUCCEEDED'), merchandise+shipping, created_at
FROM customer_order WHERE status IN ('PAYMENT_FAILED','CONFIRMED','FULFILMENT_IN_PROGRESS','PARTIALLY_SHIPPED','SHIPPED','DELIVERED');
