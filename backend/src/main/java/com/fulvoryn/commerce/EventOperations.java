package com.fulvoryn.commerce;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
class EventOperations {
    private final JdbcClient db;
    private final ObjectMapper json;

    EventOperations(JdbcClient db,ObjectMapper json) { this.db = db; this.json = json; }

    record Trace(String eventId,String correlationId,String type,Instant createdAt,Instant publishedAt,Instant consumedAt) {}
    record StockAlert(String eventId,String correlationId,String city,String sku,String type,int available,Instant consumedAt) {}
    record DeadLetter(long id,String topic,int partition,long offset,String payload,String failureType,Instant receivedAt,Instant replayedAt) {}
    record Metrics(long pendingPayments,long activeShipments,long lowStockItems,BigDecimal captured,BigDecimal refunded,
                   long deliveriesMeasured,long deliveriesOnTime) {}

    @GetMapping("/api/operations/events/{order}")
    List<Trace> trace(@PathVariable UUID order) {
        return db.sql("""
            select o.id,o.order_id,o.event_type,o.created_at,o.published_at,p.consumed_at
            from event_outbox o left join processed_event p on p.id=o.id where o.order_id=? order by o.created_at,o.id
            """).param(order.toString()).query((rs,row) ->
                new Trace(rs.getString(1),rs.getString(2),rs.getString(3),instant(rs,4),instant(rs,5),instant(rs,6))).list();
    }

    @GetMapping("/api/operations/stock-alert-events")
    List<StockAlert> stockAlerts() {
        return db.sql("""
            select e.id,concat(e.warehouse_id,':',e.sku),w.city,e.sku,e.event_type,e.available,e.consumed_at
            from stock_alert_event e join warehouse w on w.id=e.warehouse_id
            where e.consumed_at is not null order by e.consumed_at desc,e.id limit 50
            """).query((rs,row) -> new StockAlert(rs.getString(1),rs.getString(2),rs.getString(3),rs.getString(4),
                                                 rs.getString(5),rs.getInt(6),instant(rs,7))).list();
    }

    @GetMapping({"/api/operations/analytics","/api/admin/analytics"})
    Metrics analytics() {
        return db.sql("""
            select (select count(*) from customer_order where status='PAYMENT_PENDING'),
              (select count(*) from shipment where status in ('READY','PICKING','PACKED','DISPATCHED')),
              (select count(*) from low_stock_alert where resolved_at is null),
              (select coalesce(sum(amount),0) from payment_transaction where kind='CHARGE' and outcome='SUCCEEDED'),
              (select coalesce(sum(amount),0) from payment_transaction where kind='REFUND' and outcome='SUCCEEDED'),
              (select count(*) from customer_order where status='DELIVERED' and promised_delivery_at is not null),
              (select count(*) from customer_order o where o.status='DELIVERED' and o.promised_delivery_at is not null
                and (select max(e.created_at) from order_event e
                     where e.order_id=o.id and e.event_type='ShipmentDELIVERED')<=o.promised_delivery_at)
            """).query((rs,row) -> new Metrics(rs.getLong(1),rs.getLong(2),rs.getLong(3),rs.getBigDecimal(4),
                                               rs.getBigDecimal(5),rs.getLong(6),rs.getLong(7))).single();
    }

    @GetMapping("/api/admin/dead-letters")
    List<DeadLetter> deadLetters() {
        return db.sql("""
            select id,topic,kafka_partition,kafka_offset,payload,failure_type,received_at,replayed_at
            from event_dead_letter order by received_at desc,id desc limit 50
            """).query(this::map).list();
    }

    @PutMapping("/api/admin/dead-letters/{id}/replay")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    void replay(@PathVariable long id,@AuthenticationPrincipal Jwt principal) {
        var item = db.sql("""
            select id,topic,kafka_partition,kafka_offset,payload,failure_type,received_at,replayed_at
            from event_dead_letter where id=? for update
            """).param(id).query(this::map).optional()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,"Dead letter not found."));
        if (item.replayedAt() != null) return;
        String eventId = canonicalEventId(item.payload());
        int updated = switch (item.topic()) {
            case OrderEvents.ORDER_DLT -> db.sql("update event_outbox set published_at=null where id=?").param(eventId).update();
            case OrderEvents.STOCK_DLT -> db.sql("update stock_alert_event set published_at=null where id=?").param(eventId).update();
            default -> 0;
        };
        if (updated != 1) throw unsupported();
        db.sql("update event_dead_letter set replayed_at=current_timestamp(6),replayed_by=? where id=?")
            .params(Long.parseLong(principal.getSubject()),id).update();
    }

    private String canonicalEventId(String payload) {
        if (payload == null) throw unsupported();
        try {
            return UUID.fromString(json.readTree(payload).path("id").asText()).toString();
        } catch (JsonProcessingException | IllegalArgumentException error) {
            throw unsupported();
        }
    }

    private ResponseStatusException unsupported() {
        return new ResponseStatusException(HttpStatus.CONFLICT,"Replay requires a matching original outbox event.");
    }

    private DeadLetter map(ResultSet rs,int row) throws SQLException {
        return new DeadLetter(rs.getLong(1),rs.getString(2),rs.getInt(3),rs.getLong(4),rs.getString(5),
                              rs.getString(6),instant(rs,7),instant(rs,8));
    }

    private static Instant instant(ResultSet rs,int column) throws SQLException {
        var value = rs.getTimestamp(column);
        return value == null ? null : value.toInstant();
    }
}
