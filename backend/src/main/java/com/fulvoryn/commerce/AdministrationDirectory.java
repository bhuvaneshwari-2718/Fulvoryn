package com.fulvoryn.commerce;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/admin/directory")
class AdministrationDirectory {
    private final JdbcClient db;

    AdministrationDirectory(JdbcClient db) { this.db = db; }

    enum ManagedRole { CUSTOMER, WAREHOUSE_MANAGER, OPERATIONS_MANAGER }
    record Account(long id, String email, String role, boolean enabled) {}
    record AccountChange(@NotNull ManagedRole role, @NotNull Boolean enabled) {}
    record ProductRow(String sku, String name, String category, String description, BigDecimal price, boolean enabled) {}
    record ProductChange(@NotBlank @Size(max=100) String name, @NotBlank @Size(max=50) String category,
                         @NotBlank @Size(max=500) String description,
                         @NotNull @DecimalMin("0.01") @Digits(integer=8,fraction=2) BigDecimal price,
                         @NotNull Boolean enabled) {}
    record NewProduct(@NotBlank @Pattern(regexp="[A-Z0-9][A-Z0-9-]{0,31}") String sku,
                      @NotNull @Valid ProductChange product) {}
    record Warehouse(long id, String city, int capacity, BigDecimal shipping, boolean online) {}
    record WarehouseChange(@NotNull @Min(0) @Max(100000) Integer capacity,
                           @NotNull @DecimalMin("0") @Digits(integer=8,fraction=2) BigDecimal shipping,
                           @NotNull Boolean online) {}
    record Audit(String resource, String identifier, String summary, String email, Instant at) {}

    @GetMapping("/accounts")
    List<Account> accounts(@RequestParam(defaultValue="") @Size(max=80) String search) {
        return db.sql("""
            select id,email,role,enabled from account where locate(lower(?),lower(email))>0
            order by email limit 100
            """).param(search).query((rs,row) ->
                new Account(rs.getLong(1),rs.getString(2),rs.getString(3),rs.getBoolean(4))).list();
    }

    @PutMapping("/accounts/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    void changeAccount(@PathVariable long id,@Valid @RequestBody AccountChange body,@AuthenticationPrincipal Jwt principal) {
        String role = db.sql("select role from account where id=? for update").param(id).query(String.class).optional()
            .orElseThrow(() -> missing("Account"));
        if (role.equals("ADMIN")) throw new ResponseStatusException(HttpStatus.FORBIDDEN,"Administrator privileges are managed separately.");
        db.sql("update account set role=?,enabled=? where id=?").params(body.role().name(),body.enabled(),id).update();
        db.sql("update login_session set revoked_at=current_timestamp(6) where account_id=? and revoked_at is null")
            .param(id).update();
        audit(principal,"ACCOUNT",Long.toString(id),"Role "+body.role()+" · "+(body.enabled() ? "Enabled" : "Disabled"));
    }

    record AssignmentChange(@NotNull @Size(max=5) List<@NotNull @Positive Long> warehouseIds) {}

    @GetMapping("/accounts/{id}/warehouses")
    List<Long> assignments(@PathVariable long id) {
        return db.sql("select warehouse_id from warehouse_assignment where account_id=? order by warehouse_id")
            .param(id).query(Long.class).list();
    }

    @PutMapping("/accounts/{id}/warehouses")
    @Transactional
    List<Long> assign(@PathVariable long id, @Valid @RequestBody AssignmentChange change,
                      @AuthenticationPrincipal Jwt principal) {
        String role = db.sql("select role from account where id=? for update").param(id).query(String.class).optional()
            .orElseThrow(() -> missing("Account"));
        if (!role.equals("WAREHOUSE_MANAGER")) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,"Only warehouse managers can have assignments.");
        }
        List<Long> requested = change.warehouseIds().stream().distinct().sorted().toList();
        if (!db.sql("select id from warehouse").query(Long.class).list().containsAll(requested)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Unknown warehouse ID.");
        }
        List<Long> previous = assignments(id);
        if (previous.equals(requested)) return previous;
        for (long warehouse : previous) {
            if (!requested.contains(warehouse)) db.sql("delete from warehouse_assignment where account_id=? and warehouse_id=?")
                .params(id,warehouse).update();
        }
        for (long warehouse : requested) {
            if (!previous.contains(warehouse)) db.sql("insert into warehouse_assignment (account_id,warehouse_id) values (?,?)")
                .params(id,warehouse).update();
        }
        audit(principal,"ACCOUNT",Long.toString(id),"Warehouse assignments "+previous+" → "+requested);
        return requested;
    }

    @GetMapping("/products")
    List<ProductRow> products(@RequestParam(defaultValue="") @Size(max=80) String search) {
        return db.sql("""
            select sku,name,category,description,price,enabled from product
            where locate(lower(?),lower(name))>0 or locate(upper(?),sku)>0 order by name,sku limit 100
            """).params(search,search).query((rs,row) ->
                new ProductRow(rs.getString(1),rs.getString(2),rs.getString(3),rs.getString(4),rs.getBigDecimal(5),rs.getBoolean(6))).list();
    }

    @PostMapping("/products")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    ProductRow createProduct(@Valid @RequestBody NewProduct body,@AuthenticationPrincipal Jwt principal) {
        ProductChange item = body.product();
        try {
            db.sql("insert into product (sku,name,category,description,price,enabled) values (?,?,?,?,?,?)")
                .params(body.sku(),item.name().strip(),item.category().strip(),item.description().strip(),item.price(),item.enabled()).update();
        } catch (DuplicateKeyException error) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,"Product SKU is already in use.");
        }
        db.sql("insert into inventory (warehouse_id,sku,on_hand) select id,?,0 from warehouse").param(body.sku()).update();
        db.sql("insert into low_stock_alert (warehouse_id,sku) select id,? from warehouse").param(body.sku()).update();
        audit(principal,"PRODUCT",body.sku(),"Product created");
        return new ProductRow(body.sku(),item.name().strip(),item.category().strip(),item.description().strip(),item.price(),item.enabled());
    }

    @PutMapping("/products/{sku}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    void changeProduct(@PathVariable String sku,@Valid @RequestBody ProductChange item,@AuthenticationPrincipal Jwt principal) {
        int changed = db.sql("update product set name=?,category=?,description=?,price=?,enabled=? where sku=?")
            .params(item.name().strip(),item.category().strip(),item.description().strip(),item.price(),item.enabled(),sku).update();
        if (changed == 0) throw missing("Product");
        audit(principal,"PRODUCT",sku,"Product details updated");
    }

    @GetMapping("/warehouses")
    List<Warehouse> warehouses() {
        return db.sql("select id,city,capacity,shipping_base,online from warehouse order by city")
            .query((rs,row) -> new Warehouse(rs.getLong(1),rs.getString(2),rs.getInt(3),rs.getBigDecimal(4),rs.getBoolean(5))).list();
    }

    @PutMapping("/warehouses/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Transactional
    void changeWarehouse(@PathVariable long id,@Valid @RequestBody WarehouseChange body,@AuthenticationPrincipal Jwt principal) {
        if (db.sql("update warehouse set capacity=?,shipping_base=?,online=? where id=?")
            .params(body.capacity(),body.shipping(),body.online(),id).update() == 0) throw missing("Warehouse");
        audit(principal,"WAREHOUSE",Long.toString(id),"Capacity, base shipping and operational status updated");
    }

    @GetMapping("/audit")
    List<Audit> auditHistory() {
        return db.sql("""
            select l.resource_type,l.resource_id,l.summary,a.email,l.recorded_at
            from administrative_change l join account a on a.id=l.actor_id order by l.id desc limit 50
            """).query((rs,row) -> new Audit(rs.getString(1),rs.getString(2),rs.getString(3),rs.getString(4),
                                               rs.getTimestamp(5).toInstant())).list();
    }

    private void audit(Jwt principal,String resource,String identifier,String summary) {
        db.sql("insert into administrative_change (actor_id,resource_type,resource_id,summary) values (?,?,?,?)")
            .params(Long.parseLong(principal.getSubject()),resource,identifier,summary).update();
    }

    private static ResponseStatusException missing(String resource) {
        return new ResponseStatusException(HttpStatus.NOT_FOUND,resource+" not found.");
    }
}
