package com.fulvoryn.commerce;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
class InventoryLedger {
    enum Movement { RESERVE, CAPTURE, RELEASE, CANCEL, ADJUST, TRANSFER_OUT, TRANSFER_IN, RETURN_RESTOCK }
    private record Counts(int onHand, int reserved) {}
    private final JdbcClient db;

    InventoryLedger(JdbcClient db) { this.db = db; }

    @Transactional(propagation=Propagation.MANDATORY)
    boolean change(long warehouse, String sku, int onHandDelta, int reservedDelta,
                   Movement movement, String reference, long actor) {
        var previous = db.sql("""
            select on_hand,reserved from inventory where warehouse_id=? and sku=? for update
            """).params(warehouse,sku).query((rs,row) -> new Counts(rs.getInt(1),rs.getInt(2))).optional();
        if (previous.isEmpty()) return false;
        Counts before = previous.get();
        long onHand = (long) before.onHand()+onHandDelta;
        long reserved = (long) before.reserved()+reservedDelta;
        if (reserved < 0 || onHand < reserved || onHand > Integer.MAX_VALUE) return false;
        db.sql("update inventory set on_hand=?,reserved=? where warehouse_id=? and sku=?")
            .params(onHand,reserved,warehouse,sku).update();
        db.sql("""
            insert into inventory_movement (warehouse_id,sku,movement_type,reference_id,actor_id,
                previous_on_hand,on_hand,previous_reserved,reserved) values (?,?,?,?,?,?,?,?,?)
            """).params(warehouse,sku,movement.name()).param(reference).params(actor,before.onHand(),onHand,before.reserved(),reserved).update();
        long availableBefore = before.onHand()-before.reserved();
        long available = onHand-reserved;
        String alert = null;
        if (available <= 3 && availableBefore > 3) {
            alert = "OPENED";
            db.sql("""
                insert into low_stock_alert (warehouse_id,sku) values (?,?)
                on duplicate key update opened_at=current_timestamp(6),resolved_at=null
                """).params(warehouse,sku).update();
        } else if (available > 3 && availableBefore <= 3) {
            alert = "RESOLVED";
            db.sql("""
                update low_stock_alert set resolved_at=current_timestamp(6)
                where warehouse_id=? and sku=? and resolved_at is null
                """).params(warehouse,sku).update();
        }
        if (alert != null) {
            db.sql("insert into stock_alert_event (id,warehouse_id,sku,event_type,available) values (?,?,?,?,?)")
                .params(java.util.UUID.randomUUID().toString(),warehouse,sku,alert,available).update();
        }
        return true;
    }
}
