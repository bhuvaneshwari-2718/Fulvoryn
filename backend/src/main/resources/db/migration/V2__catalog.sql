INSERT INTO warehouse VALUES
(1,'Chennai',13.08,80.27,45,12,TRUE),
(2,'Bengaluru',12.97,77.59,55,12,TRUE),
(3,'Hyderabad',17.39,78.49,70,9,TRUE),
(4,'Mumbai',19.08,72.88,90,16,TRUE),
(5,'Delhi',28.61,77.21,65,10,TRUE);

INSERT INTO product VALUES
('FIELD-01','Field backpack','Carry','Weather-resistant day pack with adjustable straps.',2390.00),
('TRAVEL-01','Travel organizer','Carry','Zip organizer for cables and compact travel essentials.',890.00),
('FLASK-01','Insulated flask','Drinkware','Double-wall stainless steel flask with a screw lid.',1190.00),
('MUG-01','Trail mug','Drinkware','Insulated handled mug for mornings on the move.',790.00),
('TOTE-01','Market tote','Carry','Heavy cotton tote with an internal pocket.',690.00),
('JOURNAL-01','Field journal','Stationery','Thread-bound ruled notebook with a durable cover.',390.00);

INSERT INTO inventory (warehouse_id, sku, on_hand)
SELECT warehouse.id, product.sku,
       CASE WHEN product.sku = 'FIELD-01' THEN 2 + warehouse.id ELSE 8 + warehouse.id END
FROM warehouse CROSS JOIN product;
