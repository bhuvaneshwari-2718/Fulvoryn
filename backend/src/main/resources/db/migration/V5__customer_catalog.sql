ALTER TABLE product ADD COLUMN family_sku VARCHAR(32),
    ADD COLUMN variant_name VARCHAR(50),
    ADD CONSTRAINT product_family_fk FOREIGN KEY (family_sku) REFERENCES product(sku);

INSERT INTO product (sku,name,category,description,price) VALUES
('SLING-01','Transit sling','Carry','Crossbody bag with a reversible strap and zipped front pocket.',1490),
('DUFFEL-01','Weekender duffel','Carry','Thirty-litre canvas bag with reinforced handles and a shoe compartment.',3290),
('DAY-01','Summit daypack','Carry','Lightweight hiking pack with a ventilated back panel and hydration sleeve.',2890),
('POUCH-01','Trail essentials pouch','Carry','Flat ripstop pouch for a phone, keys and small travel items.',490),
('SLEEVE-01','Laptop folio','Carry','Padded 14-inch laptop sleeve with a document pocket.',1350),
('WALLET-01','Passport wallet','Carry','Slim travel wallet with passport, boarding pass and card slots.',950),
('CUBE-01','Packing cube set','Carry','Three mesh packing cubes with compression zippers.',1290),
('CROSS-01','Studio crossbody','Carry','Compact cotton crossbody with a divided interior.',1590),
('BOTTLE-01','Ridge water bottle','Drinkware','Seven-hundred-millilitre steel bottle with an easy-carry loop.',990),
('TUMBLER-01','Commuter tumbler','Drinkware','Four-hundred-millilitre vacuum tumbler with a slide lid.',1090),
('CARAFE-01','Camp carafe','Drinkware','One-litre insulated carafe with a controlled-pour spout.',1790),
('CUP-01','Nesting camp cups','Drinkware','Pair of nesting stainless steel cups with fold-flat handles.',890),
('TEA-01','Travel tea infuser','Drinkware','Glass tea bottle with a removable stainless steel mesh infuser.',1390),
('ESPRESSO-01','Demitasse set','Drinkware','Set of two stoneware espresso cups with heat-resistant handles.',690),
('JUG-01','Table water pitcher','Drinkware','One-and-a-half-litre borosilicate pitcher with a fitted lid.',1550),
('COLD-01','Cold brew bottle','Drinkware','Glass cold brew bottle with a removable fine-mesh filter.',1490),
('SKETCH-01','Trail sketchbook','Stationery','A5 sketchbook with heavyweight, uncoated paper.',540),
('PLANNER-01','Weekly desk planner','Stationery','Undated landscape planner with 52 weekly sheets.',650),
('INDEX-01','Pocket index cards','Stationery','Fifty heavy cards in a resealable pocket-sized case.',240),
('PENCIL-01','Graphite pencil set','Stationery','Six hexagonal graphite pencils from 2H to 4B.',430),
('PEN-01','Refillable brass pen','Stationery','Fine-point brass-bodied pen with a replaceable cartridge.',990),
('PAD-01','Grid memo pad','Stationery','A6 tear-off memo pad with a five-millimetre grid.',260),
('FOLDER-01','Document folio','Stationery','Recycled board folio with three expandable dividers.',570),
('MARK-01','Page marker set','Stationery','Reusable metal page markers in three finishes.',320);

INSERT INTO product (sku,name,category,description,price,family_sku,variant_name) VALUES
('FIELD-02','Field backpack — Graphite','Carry','Graphite day pack with adjustable straps.',2390,'FIELD-01','Graphite'),
('FLASK-02','Insulated flask — Sage','Drinkware','Sage double-wall steel flask with screw lid.',1190,'FLASK-01','Sage'),
('MUG-02','Trail mug — Copper','Drinkware','Copper-finish insulated mug with a handle.',790,'MUG-01','Copper'),
('JOURNAL-02','Field journal — Sand','Stationery','Sand cover with durable thread binding and ruled pages.',390,'JOURNAL-01','Sand');

INSERT INTO inventory (warehouse_id,sku,on_hand)
SELECT w.id,p.sku,8 + w.id FROM warehouse w CROSS JOIN product p
WHERE NOT EXISTS (SELECT 1 FROM inventory i WHERE i.warehouse_id=w.id AND i.sku=p.sku);

CREATE TABLE wishlist_item (
    customer_id BIGINT NOT NULL,
    sku VARCHAR(32) NOT NULL,
    PRIMARY KEY (customer_id,sku),
    FOREIGN KEY (customer_id) REFERENCES account(id),
    FOREIGN KEY (sku) REFERENCES product(sku)
);

CREATE TABLE customer_profile (
    customer_id BIGINT PRIMARY KEY,
    display_name VARCHAR(80) NOT NULL,
    FOREIGN KEY (customer_id) REFERENCES account(id)
);

CREATE TABLE saved_address (
    id CHAR(36) PRIMARY KEY,
    customer_id BIGINT NOT NULL,
    label VARCHAR(40) NOT NULL,
    city VARCHAR(50) NOT NULL,
    address VARCHAR(255) NOT NULL,
    FOREIGN KEY (customer_id) REFERENCES account(id),
    FOREIGN KEY (city) REFERENCES warehouse(city),
    INDEX address_owner (customer_id,label)
);
