package com.fulvoryn.commerce;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.Instant;
import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/admin/inventory")
class AdminInventory {
    record Stock(long warehouse, String city, String sku, String product, int onHand, int reserved) {}
    record Adjustment(@NotNull @Min(0) @Max(100000) Integer expectedQuantity,
                      @NotNull @Min(0) @Max(100000) Integer quantity,
                      @NotBlank @Size(max = 255) String reason) {}
    record Log(String city, String sku, int previousQuantity, int newQuantity, String reason,
               String actor, Instant time) {}

    private final JdbcClient db;
    private final InventoryLedger inventory;

    AdminInventory(JdbcClient db, InventoryLedger inventory) {
        this.db = db;
        this.inventory = inventory;
    }

    @GetMapping
    List<Stock> inventory(@RequestParam(defaultValue = "false") boolean lowOnly) {
        return db.sql("""
            select w.id, w.city, i.sku, p.name, i.on_hand, i.reserved from inventory i
            join warehouse w on w.id = i.warehouse_id join product p on p.sku = i.sku
            where (? = false or i.on_hand - i.reserved <= 3) order by w.city, p.name
            """).param(lowOnly).query((rs, row) -> new Stock(rs.getLong(1), rs.getString(2), rs.getString(3),
                                                           rs.getString(4), rs.getInt(5), rs.getInt(6))).list();
    }

    @GetMapping("/audit")
    List<Log> audit() {
        return db.sql("""
            select w.city, l.sku, l.previous_quantity, l.new_quantity, l.reason, a.email, l.created_at
            from inventory_adjustment l join warehouse w on w.id = l.warehouse_id
            join account a on a.id = l.actor_id order by l.id desc limit 50
            """).query((rs, row) -> new Log(rs.getString(1), rs.getString(2), rs.getInt(3), rs.getInt(4),
                                           rs.getString(5), rs.getString(6), rs.getTimestamp(7).toInstant())).list();
    }

    @PutMapping("/{warehouse}/{sku}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    void adjust(@AuthenticationPrincipal Jwt principal, @PathVariable long warehouse, @PathVariable String sku,
                @Valid @RequestBody Adjustment adjustment) {
        var stock = db.sql("""
            select on_hand, reserved from inventory where warehouse_id = ? and sku = ? for update
            """).params(warehouse, sku).query((rs, row) -> new int[]{rs.getInt(1), rs.getInt(2)})
            .optional().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Inventory row not found."));
        if (stock[0] != adjustment.expectedQuantity() || stock[1] > adjustment.quantity()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Stock changed or the adjustment would consume reservations.");
        }
        if (stock[0] == adjustment.quantity()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Enter a different stock count.");
        }
        long actor = Long.parseLong(principal.getSubject());
        if (!inventory.change(warehouse,sku,adjustment.quantity()-stock[0],0,
                              InventoryLedger.Movement.ADJUST,null,actor)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,"Stock adjustment was rejected.");
        }
        db.sql("""
            insert into inventory_adjustment (warehouse_id, sku, actor_id, previous_quantity, new_quantity, reason)
            values (?, ?, ?, ?, ?, ?)
            """).params(warehouse, sku, actor, stock[0], adjustment.quantity(),
                        adjustment.reason().strip()).update();
    }
}
