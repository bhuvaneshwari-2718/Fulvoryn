ALTER TABLE order_return
    ADD COLUMN return_warehouse_id BIGINT,
    ADD COLUMN tracking_reference VARCHAR(64),
    ADD COLUMN dispatched_at TIMESTAMP(6),
    ADD COLUMN disposition VARCHAR(16),
    ADD COLUMN inspected_by BIGINT,
    ADD COLUMN inspected_at TIMESTAMP(6),
    ADD COLUMN inspection_note VARCHAR(255),
    ADD FOREIGN KEY (return_warehouse_id,sku) REFERENCES inventory(warehouse_id,sku),
    ADD FOREIGN KEY (inspected_by) REFERENCES account(id),
    ADD CHECK (disposition IN ('RESTOCK','WRITE_OFF')),
    ADD INDEX return_warehouse_queue (return_warehouse_id,status,requested_at);

UPDATE order_return r SET return_warehouse_id=(
    SELECT min(s.warehouse_id) FROM shipment s
    JOIN shipment_line l ON l.shipment_id=s.id
    WHERE s.order_id=r.order_id AND l.sku=r.sku AND s.status='DELIVERED'
);
