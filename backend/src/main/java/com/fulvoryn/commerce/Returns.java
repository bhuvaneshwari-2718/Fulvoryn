package com.fulvoryn.commerce;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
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
class Returns {
    private static final String RETURN_COLUMNS = "id,order_id,sku,quantity,reason,refund_amount,status";
    private final JdbcClient db;
    private final PaymentProvider payments;
    private final Orders orders;

    Returns(JdbcClient db, PaymentProvider payments, Orders orders) {
        this.db = db;
        this.payments = payments;
        this.orders = orders;
    }

    record Line(String sku, String name, int returnable) {}
    record ReturnView(String id, String orderId, String sku, int quantity, String reason, BigDecimal refundAmount, String status) {}
    record ReturnSummary(List<Line> lines, List<ReturnView> returns) {}
    record Request(@NotBlank @Size(max=32) String sku, @NotNull @Min(1) @Max(99) Integer quantity,
                   @NotBlank @Size(max=255) String reason) {}
    enum Resolution { RECEIVE, REJECT }
    record Resolve(@NotNull Resolution resolution) {}
    private record PurchasedLine(int quantity, BigDecimal unitPrice) {}

    @GetMapping("/api/shop/orders/{order}/returns")
    ReturnSummary customerReturns(@PathVariable UUID order, @AuthenticationPrincipal Jwt principal) {
        String id = order.toString();
        String status = ownedStatus(id,actor(principal),false);
        var lines = status.equals("DELIVERED") ? db.sql("""
            select l.sku,p.name,l.quantity-coalesce(sum(r.quantity),0)
            from order_line l join product p on p.sku=l.sku
            left join order_return r on r.order_id=l.order_id and r.sku=l.sku and r.status<>'REJECTED'
            where l.order_id=? group by l.sku,p.name,l.quantity order by l.sku
            """).param(id).query((rs,row) -> new Line(rs.getString(1),rs.getString(2),rs.getInt(3))).list()
            : List.<Line>of();
        return new ReturnSummary(lines,db.sql("select "+RETURN_COLUMNS+" from order_return where order_id=? order by requested_at,id")
            .param(id).query(this::map).list());
    }

    @PostMapping("/api/shop/orders/{order}/returns")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    ReturnView request(@PathVariable UUID order, @AuthenticationPrincipal Jwt principal, @Valid @RequestBody Request body) {
        String id = order.toString();
        long customer = actor(principal);
        if (!ownedStatus(id,customer,true).equals("DELIVERED")) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,"Returns require a delivered order.");
        }
        var purchased = db.sql("select quantity,unit_price from order_line where order_id=? and sku=?")
            .params(id,body.sku()).query((rs,row) -> new PurchasedLine(rs.getInt(1),rs.getBigDecimal(2))).optional()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,"Order item not found."));
        int requested = db.sql("""
            select coalesce(sum(quantity),0) from order_return where order_id=? and sku=? and status<>'REJECTED'
            """).params(id,body.sku()).query(Integer.class).single();
        if (purchased.quantity()-requested < body.quantity()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,"Requested quantity exceeds the remaining delivered units.");
        }
        String returnId = UUID.randomUUID().toString();
        BigDecimal amount = purchased.unitPrice().multiply(BigDecimal.valueOf(body.quantity()));
        db.sql("""
            insert into order_return (id,order_id,sku,quantity,reason,refund_amount,status)
            values (?,?,?,?,?,?,'REQUESTED')
            """).params(returnId,id,body.sku(),body.quantity(),body.reason().strip(),amount).update();
        orders.recordEvent(id,customer,"ReturnRequested");
        return new ReturnView(returnId,id,body.sku(),body.quantity(),body.reason().strip(),amount,"REQUESTED");
    }

    @GetMapping("/api/admin/returns")
    List<ReturnView> adminReturns() {
        return db.sql("select "+RETURN_COLUMNS+" from order_return order by status<>'REQUESTED',requested_at desc,id limit 100")
            .query(this::map).list();
    }

    @PutMapping("/api/admin/returns/{returnId}")
    @Transactional
    ReturnView resolve(@PathVariable UUID returnId, @AuthenticationPrincipal Jwt principal, @Valid @RequestBody Resolve body) {
        String id = returnId.toString();
        String order = db.sql("select order_id from order_return where id=?").param(id).query(String.class).optional()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,"Return not found."));
        db.sql("select id from customer_order where id=? for update").param(order).query(String.class).single();
        var current = db.sql("select "+RETURN_COLUMNS+" from order_return where id=? for update").param(id).query(this::map).single();
        boolean receive = body.resolution() == Resolution.RECEIVE;
        String status = receive ? "REFUNDED" : "REJECTED";
        if (status.equals(current.status())) return current;
        if (!current.status().equals("REQUESTED")) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,"Return has already been resolved.");
        }
        long actor = actor(principal);
        if (receive) {
            var refund = payments.refund(id,current.refundAmount());
            if (refund.outcome() != PaymentProvider.Outcome.SUCCEEDED) {
                throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,"The sandbox refund was unsuccessful.");
            }
            orders.recordPayment(order,"REFUND",refund,current.refundAmount());
            orders.recordEvent(order,actor,"RefundCompleted");
        } else {
            orders.recordEvent(order,actor,"ReturnRejected");
        }
        db.sql("update order_return set status=?,resolved_at=current_timestamp(6),resolved_by=? where id=?")
            .params(status,actor,id).update();
        return new ReturnView(id,order,current.sku(),current.quantity(),current.reason(),current.refundAmount(),status);
    }

    private String ownedStatus(String order, long customer, boolean lock) {
        return db.sql("select status from customer_order where id=? and customer_id=?" + (lock ? " for update" : ""))
            .params(order,customer).query(String.class).optional()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,"Order not found."));
    }

    private ReturnView map(ResultSet rs, int row) throws SQLException {
        return new ReturnView(rs.getString(1),rs.getString(2),rs.getString(3),rs.getInt(4),rs.getString(5),rs.getBigDecimal(6),rs.getString(7));
    }

    private long actor(Jwt principal) {
        return Long.parseLong(principal.getSubject());
    }
}
