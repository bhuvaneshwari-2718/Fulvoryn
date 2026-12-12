CREATE TABLE account (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(254) NOT NULL UNIQUE,
    password_hash VARCHAR(100) NOT NULL,
    role VARCHAR(30) NOT NULL,
    CONSTRAINT account_role CHECK (role IN ('CUSTOMER','OPERATIONS_MANAGER','WAREHOUSE_MANAGER','ADMIN'))
);

CREATE TABLE product (
    sku VARCHAR(32) PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    category VARCHAR(50) NOT NULL,
    description VARCHAR(500) NOT NULL,
    price DECIMAL(10,2) NOT NULL CHECK (price > 0)
);

CREATE TABLE warehouse (
    id BIGINT PRIMARY KEY,
    city VARCHAR(50) NOT NULL UNIQUE,
    latitude DOUBLE NOT NULL,
    longitude DOUBLE NOT NULL,
    shipping_base DECIMAL(10,2) NOT NULL CHECK (shipping_base >= 0),
    capacity INT NOT NULL CHECK (capacity >= 0),
    online BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE warehouse_assignment (
    account_id BIGINT NOT NULL REFERENCES account(id),
    warehouse_id BIGINT NOT NULL REFERENCES warehouse(id),
    PRIMARY KEY (account_id, warehouse_id),
    FOREIGN KEY (account_id) REFERENCES account(id),
    FOREIGN KEY (warehouse_id) REFERENCES warehouse(id)
);

CREATE TABLE inventory (
    warehouse_id BIGINT NOT NULL,
    sku VARCHAR(32) NOT NULL,
    on_hand INT NOT NULL,
    reserved INT NOT NULL DEFAULT 0,
    PRIMARY KEY (warehouse_id, sku),
    FOREIGN KEY (warehouse_id) REFERENCES warehouse(id),
    FOREIGN KEY (sku) REFERENCES product(sku),
    CHECK (on_hand >= 0 AND reserved >= 0 AND reserved <= on_hand)
);

CREATE TABLE cart_line (
    customer_id BIGINT NOT NULL,
    sku VARCHAR(32) NOT NULL,
    quantity INT NOT NULL CHECK (quantity BETWEEN 1 AND 99),
    PRIMARY KEY (customer_id, sku),
    FOREIGN KEY (customer_id) REFERENCES account(id),
    FOREIGN KEY (sku) REFERENCES product(sku)
);

CREATE TABLE customer_order (
    id CHAR(36) PRIMARY KEY,
    customer_id BIGINT NOT NULL,
    destination VARCHAR(50) NOT NULL,
    address VARCHAR(255) NOT NULL,
    status VARCHAR(24) NOT NULL,
    merchandise DECIMAL(12,2) NOT NULL,
    shipping DECIMAL(12,2) NOT NULL,
    decision JSON NOT NULL,
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    FOREIGN KEY (customer_id) REFERENCES account(id),
    INDEX customer_orders (customer_id, created_at)
);

CREATE TABLE order_line (
    order_id CHAR(36) NOT NULL,
    sku VARCHAR(32) NOT NULL,
    quantity INT NOT NULL CHECK (quantity > 0),
    unit_price DECIMAL(10,2) NOT NULL,
    PRIMARY KEY (order_id, sku),
    FOREIGN KEY (order_id) REFERENCES customer_order(id),
    FOREIGN KEY (sku) REFERENCES product(sku)
);

CREATE TABLE shipment (
    id CHAR(36) PRIMARY KEY,
    order_id CHAR(36) NOT NULL,
    warehouse_id BIGINT NOT NULL,
    status VARCHAR(20) NOT NULL,
    estimated_days INT NOT NULL,
    FOREIGN KEY (order_id) REFERENCES customer_order(id),
    FOREIGN KEY (warehouse_id) REFERENCES warehouse(id),
    INDEX warehouse_tasks (warehouse_id, status)
);

CREATE TABLE shipment_line (
    shipment_id CHAR(36) NOT NULL,
    sku VARCHAR(32) NOT NULL,
    quantity INT NOT NULL CHECK (quantity > 0),
    PRIMARY KEY (shipment_id, sku),
    FOREIGN KEY (shipment_id) REFERENCES shipment(id),
    FOREIGN KEY (sku) REFERENCES product(sku)
);

CREATE TABLE order_event (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    order_id CHAR(36) NOT NULL,
    actor_id BIGINT NOT NULL,
    event_type VARCHAR(40) NOT NULL,
    created_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    FOREIGN KEY (order_id) REFERENCES customer_order(id),
    FOREIGN KEY (actor_id) REFERENCES account(id),
    INDEX event_timeline (order_id, id)
);
