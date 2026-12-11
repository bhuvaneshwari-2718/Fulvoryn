package com.fulvoryn.commerce;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
class OperationsWorkspace {
    private final JdbcClient db;
    private final Orders orders;

    OperationsWorkspace(JdbcClient db, Orders orders) {
        this.db = db;
        this.orders = orders;
    }

    record OrderRow(String id, String destination, String status, Instant createdAt) {}
    record ShipmentRow(String id, String orderId, String city, String status, int estimatedDays) {}
    record Stock(long warehouseId, String city, String sku, String product, int onHand, int reserved, Instant alertOpenedAt) {}
    record Movement(String city, String sku, int previousOnHand, int onHand, int previousReserved, int reserved,
                    Instant recordedAt, String type, String reference, long actor) {}

    @GetMapping("/api/operations/orders")
    List<OrderRow> orderSearch(@RequestParam(defaultValue="") @Size(max=60) String search,
                               @RequestParam(defaultValue="") @Size(max=30) String status,
                               @RequestParam(defaultValue="0") @Min(0) @Max(500) int page) {
        return db.sql("""
            select id,destination,status,created_at from customer_order
            where (locate(?,id)>0 or locate(lower(?),lower(destination))>0)
              and (?='' or status=?)
            order by created_at desc,id limit 30 offset ?
            """).params(search,search,status,status,page*30).query((rs,row) ->
                new OrderRow(rs.getString(1),rs.getString(2),rs.getString(3),rs.getTimestamp(4).toInstant())).list();
    }

    @GetMapping("/api/operations/orders/{order}")
    Orders.OrderDetail order(@PathVariable UUID order) {
        String id = order.toString();
        Long owner = db.sql("select customer_id from customer_order where id=?").param(id).query(Long.class).optional()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,"Order not found."));
        return orders.detail(owner,id);
    }

    @GetMapping("/api/operations/shipments")
    List<ShipmentRow> shipments(@RequestParam(defaultValue="") @Size(max=60) String search,
                                 @RequestParam(defaultValue="") @Size(max=30) String status,
                                 @RequestParam(defaultValue="0") @Min(0) @Max(500) int page) {
        return db.sql("""
            select s.id,s.order_id,w.city,s.status,s.estimated_days
            from shipment s join warehouse w on w.id=s.warehouse_id join customer_order o on o.id=s.order_id
            where (locate(?,s.id)>0 or locate(?,s.order_id)>0 or locate(lower(?),lower(w.city))>0)
                and (?='' or s.status=?)
            order by o.created_at desc,s.id limit 30 offset ?
            """).params(search,search,search,status,status,page*30).query((rs,row) ->
                new ShipmentRow(rs.getString(1),rs.getString(2),rs.getString(3),rs.getString(4),rs.getInt(5))).list();
    }

    @GetMapping("/api/operations/inventory")
    List<Stock> inventory(@RequestParam(defaultValue="") @Size(max=60) String search,
                          @RequestParam(defaultValue="false") boolean alertsOnly) {
        return db.sql("""
            select i.warehouse_id,w.city,p.sku,p.name,i.on_hand,i.reserved,a.opened_at
            from inventory i join warehouse w on w.id=i.warehouse_id join product p on p.sku=i.sku
            left join low_stock_alert a on a.warehouse_id=i.warehouse_id and a.sku=i.sku and a.resolved_at is null
            where (locate(lower(?),lower(w.city))>0 or locate(lower(?),lower(p.name))>0 or locate(upper(?),p.sku)>0)
                and (?=false or a.opened_at is not null)
            order by w.city,p.name limit 250
            """).params(search,search,search,alertsOnly).query((rs,row) -> {
                var opened = rs.getTimestamp(7);
                return new Stock(rs.getLong(1),rs.getString(2),rs.getString(3),rs.getString(4),
                    rs.getInt(5),rs.getInt(6),opened == null ? null : opened.toInstant());
            }).list();
    }

    @GetMapping("/api/operations/inventory/{warehouse}/{sku}/history")
    List<Movement> operationsHistory(@PathVariable long warehouse,@PathVariable String sku) {
        return history(warehouse,sku);
    }

    @GetMapping("/api/warehouse/inventory/{warehouse}/{sku}/history")
    List<Movement> warehouseHistory(@AuthenticationPrincipal Jwt principal,@PathVariable long warehouse,@PathVariable String sku) {
        if (db.sql("select count(*) from warehouse_assignment where account_id=? and warehouse_id=?")
            .params(Long.parseLong(principal.getSubject()),warehouse).query(Integer.class).single() != 1) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND,"Inventory not found.");
        }
        return history(warehouse,sku);
    }

    private List<Movement> history(long warehouse,String sku) {
        return db.sql("""
            select w.city,m.sku,m.previous_on_hand,m.on_hand,m.previous_reserved,m.reserved,m.recorded_at,m.movement_type,m.reference_id,m.actor_id
            from inventory_movement m join warehouse w on w.id=m.warehouse_id
            where m.warehouse_id=? and m.sku=? order by m.id desc limit 50
            """).params(warehouse,sku).query((rs,row) -> new Movement(rs.getString(1),rs.getString(2),rs.getInt(3),
                rs.getInt(4),rs.getInt(5),rs.getInt(6),rs.getTimestamp(7).toInstant(),rs.getString(8),rs.getString(9),rs.getLong(10))).list();
    }
}
