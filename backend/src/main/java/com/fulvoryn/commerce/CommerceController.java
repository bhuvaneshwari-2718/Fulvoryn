package com.fulvoryn.commerce;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

@RestController
class CommerceController {
    private final Orders orders;
    private final JdbcClient db;

    CommerceController(Orders orders, JdbcClient db) {
        this.orders = orders;
        this.db = db;
    }

    record Quantity(@NotNull @Min(0) @Max(99) Integer quantity) {}
    record Checkout(@NotNull UUID requestId, @NotBlank @Size(max = 50) String destination,
                    @NotBlank @Size(max = 255) String address, @NotNull Orders.Payment payment, @Min(1) @Max(30) Integer maximumDays) {}
    record Transition(@NotBlank @Size(max = 20) String status) {}
    record Metric(String status, long orders) {}

    @GetMapping("/api/shop/cart")
    List<Orders.CartLine> cart(@AuthenticationPrincipal Jwt principal) {
        return orders.cart(account(principal));
    }

    @PutMapping("/api/shop/cart/{sku}")
    List<Orders.CartLine> updateCart(@AuthenticationPrincipal Jwt principal, @PathVariable String sku,
                                     @Valid @RequestBody Quantity body) {
        orders.changeCart(account(principal), sku, body.quantity());
        return orders.cart(account(principal));
    }

    @GetMapping("/api/shop/delivery-quote")
    Orders.DeliveryQuote quote(@AuthenticationPrincipal Jwt principal, @RequestParam String destination, @RequestParam(required=false) @Min(1) @Max(30) Integer maximumDays) {
        return orders.quote(account(principal),destination,maximumDays);
    }

    @PostMapping("/api/shop/orders/{id}/cancel")
    Orders.OrderDetail cancel(@AuthenticationPrincipal Jwt principal, @PathVariable UUID id) {
        return orders.cancel(account(principal),id.toString());
    }

    @PostMapping("/api/shop/checkout")
    Orders.OrderView checkout(@AuthenticationPrincipal Jwt principal, @Valid @RequestBody Checkout body) {
        return orders.checkout(account(principal), body.requestId(), body.destination(), body.address(), body.payment(),body.maximumDays());
    }

    @GetMapping("/api/shop/orders")
    List<Orders.OrderView> orders(@AuthenticationPrincipal Jwt principal) {
        return orders.history(account(principal));
    }

    @GetMapping("/api/shop/orders/{id}")
    Orders.OrderDetail order(@AuthenticationPrincipal Jwt principal, @PathVariable UUID id) {
        return orders.detail(account(principal), id.toString());
    }

    @GetMapping("/api/warehouse/tasks")
    List<Orders.Task> tasks(@AuthenticationPrincipal Jwt principal) {
        return orders.tasks(account(principal));
    }

    @PostMapping("/api/warehouse/tasks/{id}/advance")
    List<Orders.Task> advance(@AuthenticationPrincipal Jwt principal, @PathVariable UUID id,
                               @Valid @RequestBody Transition transition) {
        orders.advance(account(principal), id.toString(), transition.status());
        return orders.tasks(account(principal));
    }

    @GetMapping("/api/operations/metrics")
    List<Metric> metrics() {
        return db.sql("select status, count(*) from customer_order group by status order by status")
            .query((rs, row) -> new Metric(rs.getString(1), rs.getLong(2))).list();
    }

    private long account(Jwt principal) {
        return Long.parseLong(principal.getSubject());
    }
}
