CREATE TABLE allocation_policy (
    version BIGINT AUTO_INCREMENT PRIMARY KEY,
    strategy VARCHAR(24) NOT NULL,
    cost_weight INT NOT NULL,
    speed_weight INT NOT NULL,
    split_weight INT NOT NULL,
    maximum_days INT,
    change_reason VARCHAR(255) NOT NULL,
    published_by BIGINT,
    published_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    FOREIGN KEY (published_by) REFERENCES account(id),
    CHECK (strategy IN ('BASELINE','FASTEST','LOWEST_COST','HIGHEST_STOCK','BALANCED','MIN_SPLITS')),
    CHECK (cost_weight >= 0 AND speed_weight >= 0 AND split_weight >= 0
        AND cost_weight + speed_weight + split_weight = 100),
    CHECK (maximum_days BETWEEN 1 AND 30)
);

INSERT INTO allocation_policy (version,strategy,cost_weight,speed_weight,split_weight,change_reason)
VALUES (1,'BALANCED',35,40,25,'Baseline production allocation policy');

CREATE TABLE active_allocation_policy (
    id TINYINT PRIMARY KEY CHECK (id = 1),
    policy_version BIGINT NOT NULL,
    FOREIGN KEY (policy_version) REFERENCES allocation_policy(version)
);
INSERT INTO active_allocation_policy VALUES (1,1);

ALTER TABLE customer_order ADD COLUMN policy_version BIGINT,
    ADD COLUMN delivery_limit_days INT,
    ADD COLUMN promised_delivery_at TIMESTAMP(6),
    ADD CONSTRAINT order_policy_fk FOREIGN KEY (policy_version) REFERENCES allocation_policy(version);
