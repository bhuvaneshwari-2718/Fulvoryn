package com.fulvoryn.commerce;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/warehouse")
class WarehouseTransfers {
    private final JdbcClient db;
    private final InventoryLedger inventory;
    WarehouseTransfers(JdbcClient db, InventoryLedger inventory) { this.db = db; this.inventory = inventory; }

    record Stock(long warehouseId, String city, String sku, String product, int available) {}
    record Hub(long id, String city) {}
    record Transfer(String id, String source, String destination, String sku, int quantity,
                    Instant dispatchedAt, Instant receivedAt, boolean canReceive) {}
    record Dispatch(@NotNull UUID requestId, @Positive long source, @Positive long destination,
                    @NotBlank @Size(max=32) String sku, @Min(1) @Max(100000) int quantity) {}
    record Workspace(List<Stock> stock, List<Hub> destinations, List<Transfer> transfers) {}

    @GetMapping("/inventory")
    Workspace inventory(@AuthenticationPrincipal Jwt principal) {
        long user = actor(principal);
        var stock = db.sql("""
            select i.warehouse_id,w.city,i.sku,p.name,i.on_hand-i.reserved from inventory i
            join warehouse_assignment a on a.warehouse_id=i.warehouse_id
            join warehouse w on w.id=i.warehouse_id join product p on p.sku=i.sku
            where a.account_id=? order by w.city,p.name
            """).param(user).query((rs,row) ->
                new Stock(rs.getLong(1),rs.getString(2),rs.getString(3),rs.getString(4),rs.getInt(5))).list();
        var destinations = db.sql("select id,city from warehouse where online order by city")
            .query((rs,row) -> new Hub(rs.getLong(1),rs.getString(2))).list();
        return new Workspace(stock,destinations,transfers(user));
    }

    @PostMapping("/transfers")
    @Transactional
    Transfer dispatch(@AuthenticationPrincipal Jwt principal,@Valid @RequestBody Dispatch body) {
        long user = actor(principal);
        db.sql("select id from account where id=? for update").param(user).query(Long.class).single();
        if (body.source() == body.destination()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Choose another warehouse.");
        if (db.sql("select count(*) from warehouse_assignment where account_id=? and warehouse_id=?")
            .params(user,body.source()).query(Integer.class).single() != 1) throw missing();
        String id = UUID.nameUUIDFromBytes((user+":"+body.requestId()).getBytes(StandardCharsets.UTF_8)).toString();
        // Lock both stock rows in the same order as checkout to avoid cross-transfer deadlocks.
        var locked = db.sql("""
            select warehouse_id from inventory where warehouse_id in (?,?) and sku=?
            order by warehouse_id,sku for update
            """).params(body.source(),body.destination(),body.sku()).query(Long.class).list();
        if (locked.size() != 2) throw missing();
        var existing = transfers(user).stream().filter(transfer -> transfer.id().equals(id)).findFirst();
        if (existing.isPresent()) return existing.get();
        try {
            db.sql("""
                insert into stock_transfer (id,source_id,destination_id,sku,quantity,dispatched_by)
                values (?,?,?,?,?,?)
                """).params(id,body.source(),body.destination(),body.sku(),body.quantity(),user).update();
        } catch (DuplicateKeyException duplicate) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,"This transfer identifier is already in use.");
        }
        if (!inventory.change(body.source(),body.sku(),-body.quantity(),0,InventoryLedger.Movement.TRANSFER_OUT,id,user)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,"Insufficient available stock.");
        }
        return transfers(user).stream().filter(transfer -> transfer.id().equals(id)).findFirst().orElseThrow();
    }

    @PutMapping("/transfers/{transfer}/receive")
    @Transactional
    Transfer receive(@AuthenticationPrincipal Jwt principal,@PathVariable UUID transfer) {
        long user = actor(principal);
        String id = transfer.toString();
        var row = db.sql("""
            select t.destination_id,t.sku,t.quantity from stock_transfer t
            join warehouse_assignment a on a.warehouse_id=t.destination_id where t.id=? and a.account_id=?
            """).params(id,user).query((rs,index) -> new Receipt(rs.getLong(1),rs.getString(2),rs.getInt(3)))
            .optional().orElseThrow(this::missing);
        db.sql("select warehouse_id from inventory where warehouse_id=? and sku=? for update")
            .params(row.warehouse(),row.sku()).query(Long.class).single();
        int changed = db.sql("""
            update stock_transfer set received_by=?,received_at=current_timestamp(6) where id=? and received_at is null
            """).params(user,id).update();
        if (changed == 1 && !inventory.change(row.warehouse(),row.sku(),row.quantity(),0,
                                              InventoryLedger.Movement.TRANSFER_IN,id,user)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,"Destination stock limit exceeded.");
        }
        Instant receivedAt = db.sql("select received_at from stock_transfer where id=? for update")
            .param(id).query((rs,index) -> rs.getTimestamp(1).toInstant()).single();
        var result = transfers(user).stream().filter(item -> item.id().equals(id)).findFirst().orElseThrow();
        return new Transfer(result.id(),result.source(),result.destination(),result.sku(),result.quantity(),
                            result.dispatchedAt(),receivedAt,true);
    }

    private List<Transfer> transfers(long user) {
        return db.sql("""
            select t.id,s.city,d.city,t.sku,t.quantity,t.dispatched_at,t.received_at,
              exists(select 1 from warehouse_assignment a where a.warehouse_id=t.destination_id and a.account_id=?)
            from stock_transfer t join warehouse s on s.id=t.source_id join warehouse d on d.id=t.destination_id
            where exists(select 1 from warehouse_assignment a
                         where a.warehouse_id in(t.source_id,t.destination_id) and a.account_id=?)
            order by t.dispatched_at desc,t.id
            """).params(user,user).query((rs,row) -> {
                var received = rs.getTimestamp(7);
                return new Transfer(rs.getString(1),rs.getString(2),rs.getString(3),rs.getString(4),rs.getInt(5),
                    rs.getTimestamp(6).toInstant(),received == null ? null : received.toInstant(),rs.getBoolean(8));
            }).list();
    }

    private record Receipt(long warehouse,String sku,int quantity) {}
    private ResponseStatusException missing() { return new ResponseStatusException(HttpStatus.NOT_FOUND,"Warehouse stock or transfer not found."); }
    private long actor(Jwt principal) { return Long.parseLong(principal.getSubject()); }
}
