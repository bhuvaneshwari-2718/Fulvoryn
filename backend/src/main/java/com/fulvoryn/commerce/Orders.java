package com.fulvoryn.commerce;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fulvoryn.allocation.AllocationEngine;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
class Orders {
    enum Payment { APPROVE, DECLINE, TIMEOUT, ASYNC_APPROVE, ASYNC_DECLINE, ASYNC_TIMEOUT }
    record CartLine(String sku, String name, int quantity, BigDecimal price) {}
    record Hub(long id, String city, double lat, double lon, BigDecimal base, int capacity, boolean online) {}
    record OrderView(String id, String destination, String status, BigDecimal merchandise, BigDecimal shipping, java.time.Instant promisedDeliveryAt) {}
    record ShipmentView(String id, String city, String status, int estimatedDays) {}
    record PaymentView(String reference, String kind, String outcome, BigDecimal amount) {}
    record OrderDetail(OrderView order, List<ShipmentView> shipments, List<String> timeline, List<PaymentView> payments) {}
    record DeliveryQuote(String destination, BigDecimal merchandise, BigDecimal shipping, int estimatedDays,
                         int shipmentCount, Map<String, Integer> unfulfilled, long policyVersion, Integer deliveryLimitDays) {}
    private record Plan(List<Hub> hubs, BigDecimal merchandise, AllocationEngine.Comparison comparison,
                        AllocationEngine.Decision decision, AllocationPolicies.Policy policy, Integer deliveryLimit) {}
    private record ReservedLine(long warehouse, String sku, int quantity, int days) {}
    private record Pending(long customer, BigDecimal amount, Payment payment, boolean expired) {}
    private record StockReturn(long warehouse, String sku, int quantity) {}
    record Task(String id, String orderId, String city, String status, String destination) {}

    private final JdbcClient db;
    private final ObjectMapper json;
    private final PaymentProvider paymentProvider;
    private final AllocationPolicies policies;
    private final InventoryLedger inventory;
    private final int settlementDelay;
    private final int reservationTtl;
    private final AllocationEngine allocation = new AllocationEngine();

    Orders(JdbcClient db, ObjectMapper json, PaymentProvider paymentProvider, AllocationPolicies policies, InventoryLedger inventory,
           @Value("${fulvoryn.payment.delay-seconds:5}") int settlementDelay,
           @Value("${fulvoryn.payment.reservation-ttl-seconds:30}") int reservationTtl) {
        if (settlementDelay < 1 || reservationTtl <= settlementDelay) {
            throw new IllegalArgumentException("Payment settlement delay must be positive and shorter than reservation expiry.");
        }
        this.settlementDelay = settlementDelay;
        this.reservationTtl = reservationTtl;
        this.db = db;
        this.json = json;
        this.paymentProvider = paymentProvider;
        this.policies = policies;
        this.inventory = inventory;
    }

    List<CartLine> cart(long user) {
        return db.sql("""
            select p.sku, p.name, c.quantity, p.price from cart_line c
            join product p on p.sku = c.sku where c.customer_id = ? order by p.sku
            """).param(user).query((rs, row) ->
                new CartLine(rs.getString(1), rs.getString(2), rs.getInt(3), rs.getBigDecimal(4))).list();
    }

    @Transactional
    void changeCart(long user, String sku, int quantity) {
        lockAccount(user);
        if (quantity == 0) {
            db.sql("delete from cart_line where customer_id = ? and sku = ?").params(user, sku).update();
            return;
        }
        if (db.sql("""
            select count(*) from product p join product root on root.sku=coalesce(p.family_sku,p.sku)
            where p.sku=? and p.enabled=true and root.enabled=true
            """).param(sku).query(Integer.class).single() == 0) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Product not found.");
        }
        db.sql("""
            insert into cart_line (customer_id, sku, quantity) values (?, ?, ?) as line
            on duplicate key update quantity = line.quantity
            """).params(user, sku, quantity).update();
    }

    @Transactional
    OrderView checkout(long customer, UUID requestId, String city, String address, Payment payment, Integer maximumDays) {
        lockAccount(customer);
        String id = UUID.nameUUIDFromBytes((customer + ":" + requestId).getBytes(java.nio.charset.StandardCharsets.UTF_8)).toString();
        var prior = history(customer).stream().filter(order -> order.id().equals(id)).findFirst();
        if (prior.isPresent()) return prior.get();
        if (db.sql("select count(*) from customer_order where id = ?").param(id).query(Integer.class).single() != 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Checkout identifier is in use.");
        }
        List<CartLine> cart = cart(customer);
        if (cart.isEmpty()) throw new ResponseStatusException(HttpStatus.CONFLICT, "Add products before checking out.");
        ensureEnabledCart(customer);
        Plan plan = plan(cart,city,true,maximumDays);
        var decision = plan.decision();
        BigDecimal merchandise = plan.merchandise();
        if (!decision.unfulfilled().isEmpty()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "The network cannot fulfil this basket.");
        }
        db.sql("""
            insert into customer_order (id,customer_id,destination,address,status,merchandise,shipping,decision,
                policy_version,delivery_limit_days,promised_delivery_at)
            values (?,?,?,?,'INVENTORY_RESERVED',?,?,?,?,?,timestampadd(DAY,?,current_timestamp(6)))
            """).params(id,customer,city,address,merchandise,decision.shipping(),encodeDecision(plan.comparison()),
                        plan.policy().version()).param(plan.deliveryLimit()).param(decision.days()).update();
        for (CartLine line : cart) {
            db.sql("insert into order_line values (?, ?, ?, ?)").params(id, line.sku(), line.quantity(), line.price()).update();
        }
        recordEvent(id, customer, "InventoryReserved");
        Map<String, Long> hubIds = new LinkedHashMap<>();
        plan.hubs().forEach(hub -> hubIds.put(hub.city(), hub.id()));
        for (var shipment : decision.shipments()) {
            long hub = hubIds.get(shipment.warehouse());
            shipment.items().forEach((sku, quantity) -> {
                if (!inventory.change(hub,sku,0,quantity,InventoryLedger.Movement.RESERVE,id,customer)) {
                    throw new IllegalStateException("Allocation exceeded locked inventory.");
                }
                db.sql("insert into checkout_reservation values (?,?,?,?,?)")
                    .params(id,hub,sku,quantity,shipment.days()).update();
            });
        }

        BigDecimal amount = merchandise.add(decision.shipping());
        String status;
        switch (payment) {
            case ASYNC_APPROVE, ASYNC_DECLINE, ASYNC_TIMEOUT -> {
                Payment outcome = switch (payment) {
                    case ASYNC_APPROVE -> Payment.APPROVE;
                    case ASYNC_DECLINE -> Payment.DECLINE;
                    default -> Payment.TIMEOUT;
                };
                db.sql("""
                    insert into payment_reconciliation (order_id,sandbox_outcome,ready_at,expires_at)
                    values (?,?,if(?='TIMEOUT',null,timestampadd(SECOND,?,current_timestamp(6))),
                        timestampadd(SECOND,?,current_timestamp(6)))
                    """).params(id,outcome.name(),outcome.name(),settlementDelay,reservationTtl).update();
                status = "PAYMENT_PENDING";
                db.sql("update customer_order set status=? where id=?").params(status,id).update();
                db.sql("delete from cart_line where customer_id=?").param(customer).update();
                recordEvent(id,customer,"PaymentPending");
            }
            default -> {
                status = settle(id,customer,amount,payment,false);
                if (status.equals("CONFIRMED")) {
                    db.sql("delete from cart_line where customer_id=?").param(customer).update();
                }
            }
        }
        return db.sql("""
            select id,destination,status,merchandise,shipping,promised_delivery_at from customer_order where id=?
            """).param(id).query(this::orderView).single();
    }

    List<String> duePayments() {
        return db.sql("""
            select order_id from payment_reconciliation where settled_at is null
                and (ready_at<=current_timestamp(6) or expires_at<=current_timestamp(6))
            order by coalesce(ready_at,expires_at),order_id limit 25
            """).query(String.class).list();
    }

    @Transactional
    void reconcile(String id) {
        if (db.sql("select id from customer_order where id=? and status='PAYMENT_PENDING' for update skip locked")
                .param(id).query(String.class).optional().isEmpty()) return;
        var pending = db.sql("""
            select o.customer_id,o.shipping+o.merchandise,p.sandbox_outcome,p.expires_at<=current_timestamp(6)
            from payment_reconciliation p join customer_order o on o.id=p.order_id
            where p.order_id=? and p.settled_at is null
                and (p.ready_at<=current_timestamp(6) or p.expires_at<=current_timestamp(6))
            """).param(id).query((rs,row) -> new Pending(rs.getLong(1),rs.getBigDecimal(2),
                Payment.valueOf(rs.getString(3)),rs.getBoolean(4))).optional();
        if (pending.isEmpty()) return;
        var payment = pending.get();
        settle(id,payment.customer(),payment.amount(),payment.expired() ? Payment.TIMEOUT : payment.payment(),payment.expired());
        db.sql("update payment_reconciliation set settled_at=current_timestamp(6) where order_id=?").param(id).update();
    }

    private String settle(String id, long customer, BigDecimal amount, Payment payment, boolean expired) {
        var charge = paymentProvider.charge(id,amount,payment);
        recordPayment(id,"CHARGE",charge,amount);
        boolean approved = charge.outcome() == PaymentProvider.Outcome.SUCCEEDED;
        boolean timedOut = charge.outcome() == PaymentProvider.Outcome.TIMED_OUT;
        recordEvent(id,customer,approved ? "PaymentConfirmed" : timedOut ? "PaymentTimedOut" : "PaymentFailed");
        var lines = db.sql("""
            select warehouse_id,sku,quantity,estimated_days from checkout_reservation
            where order_id=? order by warehouse_id,sku
            """).param(id).query((rs,row) ->
                new ReservedLine(rs.getLong(1),rs.getString(2),rs.getInt(3),rs.getInt(4))).list();
        if (lines.isEmpty()) throw new IllegalStateException("Payment has no reserved inventory.");
        Map<Long,String> shipmentIds = new LinkedHashMap<>();
        for (var line : lines) {
            var movement = approved ? InventoryLedger.Movement.CAPTURE : InventoryLedger.Movement.RELEASE;
            if (!inventory.change(line.warehouse(),line.sku(),approved ? -line.quantity() : 0,-line.quantity(),
                                  movement,id,customer)) {
                throw new IllegalStateException("Stock no longer backs the reservation.");
            }
            if (approved) {
                String shipment = shipmentIds.computeIfAbsent(line.warehouse(), warehouse -> {
                    String shipmentId = UUID.randomUUID().toString();
                    db.sql("insert into shipment values (?, ?, ?, 'READY', ?)")
                        .params(shipmentId,id,warehouse,line.days()).update();
                    return shipmentId;
                });
                db.sql("insert into shipment_line values (?, ?, ?)").params(shipment,line.sku(),line.quantity()).update();
            }
        }
        String status = approved ? "CONFIRMED" : timedOut ? "PAYMENT_TIMED_OUT" : "PAYMENT_FAILED";
        db.sql("update customer_order set status=? where id=?").params(status,id).update();
        if (expired) recordEvent(id,customer,"ReservationExpired");
        if (!approved) recordEvent(id,customer,"InventoryReleased");
        return status;
    }

    @Transactional(readOnly = true)
    DeliveryQuote quote(long customer, String city, Integer maximumDays) {
        var cart = cart(customer);
        if (cart.isEmpty()) throw new ResponseStatusException(HttpStatus.CONFLICT,"Add products before previewing delivery.");
        ensureEnabledCart(customer);
        Plan plan = plan(cart,city,false,maximumDays);
        var decision = plan.decision();
        return new DeliveryQuote(city,plan.merchandise(),decision.shipping(),decision.days(),
                                 decision.shipments().size(),decision.unfulfilled(),plan.policy().version(),plan.deliveryLimit());
    }

    private void ensureEnabledCart(long customer) {
        int disabled = db.sql("""
            select count(*) from cart_line c join product p on p.sku=c.sku
             join product root on root.sku=coalesce(p.family_sku,p.sku)
             where c.customer_id=? and (not p.enabled or not root.enabled)
            """).param(customer).query(Integer.class).single();
        if (disabled != 0) throw new ResponseStatusException(HttpStatus.CONFLICT,"Remove unavailable products from your cart.");
    }

    private Plan plan(List<CartLine> cart, String city, boolean lockInventory, Integer maximumDays) {
        var policy = policies.active();
        Integer limit = policy.effectiveLimit(maximumDays);
        List<Hub> hubs = db.sql("""
            select id, city, latitude, longitude, shipping_base, capacity, online from warehouse order by id
            """).query((rs, row) -> new Hub(rs.getLong(1), rs.getString(2), rs.getDouble(3), rs.getDouble(4),
                                            rs.getBigDecimal(5), rs.getInt(6), rs.getBoolean(7))).list();
        Hub destination = hubs.stream().filter(hub -> hub.city().equals(city)).findFirst()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Unknown destination."));
        Map<Long, Map<String, Integer>> availability = new LinkedHashMap<>();
        // The demo network is small. Lock its inventory rows in primary-key order before planning.
        db.sql("select warehouse_id, sku, on_hand - reserved from inventory order by warehouse_id, sku"
            + (lockInventory ? " for update" : ""))
            .query((rs, row) -> {
                availability.computeIfAbsent(rs.getLong(1), ignored -> new LinkedHashMap<>())
                    .put(rs.getString(2), rs.getInt(3));
                return row;
            }).list();
        Map<String, Integer> demand = new LinkedHashMap<>();
        BigDecimal merchandise = BigDecimal.ZERO;
        for (CartLine line : cart) {
            demand.put(line.sku(), line.quantity());
            merchandise = merchandise.add(line.price().multiply(BigDecimal.valueOf(line.quantity())));
        }
        var comparison = allocation.compare(demand, hubs.stream().map(hub -> {
            double km = distance(hub, destination);
            BigDecimal cost = hub.base().add(BigDecimal.valueOf(km * 0.04)).setScale(2, RoundingMode.HALF_UP);
            return new AllocationEngine.Warehouse(hub.city(), hub.online(), hub.capacity(),
                availability.getOrDefault(hub.id(), Map.of()), cost, 1 + (int) Math.ceil(km / 650));
        }).toList(),policy.costWeight(),policy.speedWeight(),policy.splitWeight(),
            limit == null ? Integer.MAX_VALUE : limit);
        var decision = comparison.decisions().stream()
            .filter(value -> value.strategy() == policy.strategy()).findFirst().orElseThrow();
        return new Plan(hubs,merchandise,comparison,decision,policy,limit);
    }

    @Transactional
    OrderDetail cancel(long customer, String orderId) {
        String status = db.sql("select status from customer_order where id=? and customer_id=? for update")
            .params(orderId,customer).query(String.class).optional()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,"Order not found."));
        if (status.equals("CANCELLED")) return detail(customer,orderId);
        if (!status.equals("CONFIRMED")) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,"Only orders awaiting picking can be cancelled.");
        }
        BigDecimal capture = db.sql("""
            select amount from payment_transaction where order_id=? and kind='CHARGE' and outcome='SUCCEEDED'
            """).param(orderId).query(BigDecimal.class).optional()
            .orElseThrow(() -> new IllegalStateException("Confirmed order has no captured payment."));
        var stock = db.sql("""
            select s.warehouse_id,l.sku,sum(l.quantity) from shipment s
            join shipment_line l on l.shipment_id=s.id where s.order_id=?
            group by s.warehouse_id,l.sku order by s.warehouse_id,l.sku
            """).param(orderId).query((rs,row) -> new StockReturn(rs.getLong(1),rs.getString(2),rs.getInt(3))).list();
        var refund = paymentProvider.refund(orderId,capture);
        if (refund.outcome() != PaymentProvider.Outcome.SUCCEEDED) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,"The sandbox refund was unsuccessful.");
        }
        recordPayment(orderId,"REFUND",refund,capture);
        for (StockReturn item : stock) {
            if (!inventory.change(item.warehouse(),item.sku(),item.quantity(),0,
                                  InventoryLedger.Movement.CANCEL,orderId,customer)) {
                throw new IllegalStateException("Unable to restore cancelled stock.");
            }
        }
        db.sql("update shipment set status='CANCELLED' where order_id=?").param(orderId).update();
        db.sql("update customer_order set status='CANCELLED' where id=?").param(orderId).update();
        recordEvent(orderId,customer,"OrderCancelled");
        recordEvent(orderId,customer,"PaymentRefunded");
        return detail(customer,orderId);
    }

    void recordPayment(String order, String kind, PaymentProvider.Result result, BigDecimal amount) {
        db.sql("insert into payment_transaction (order_id,reference,kind,outcome,amount) values (?,?,?,?,?)")
            .params(order,result.reference(),kind,result.outcome().name(),amount).update();
    }

    private OrderView orderView(java.sql.ResultSet rs, int row) throws java.sql.SQLException {
        var promise = rs.getTimestamp(6);
        return new OrderView(rs.getString(1),rs.getString(2),rs.getString(3),rs.getBigDecimal(4),
                             rs.getBigDecimal(5),promise == null ? null : promise.toInstant());
    }

    List<OrderView> history(long customer) {
        return db.sql("""
            select id, destination, status, merchandise, shipping, promised_delivery_at from customer_order
            where customer_id = ? order by created_at desc, id
            """).param(customer).query(this::orderView).list();
    }

    OrderDetail detail(long customer, String id) {
        OrderView order = db.sql("""
            select id, destination, status, merchandise, shipping, promised_delivery_at from customer_order where id = ? and customer_id = ?
            """).params(id, customer)
            .query(this::orderView)
            .optional().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Order not found."));
        var shipments = db.sql("""
            select s.id, w.city, s.status, s.estimated_days from shipment s
            join warehouse w on w.id = s.warehouse_id where s.order_id = ? order by w.city
            """).param(id).query((rs, row) -> new ShipmentView(rs.getString(1), rs.getString(2), rs.getString(3),
                                                               rs.getInt(4))).list();
        var events = db.sql("select event_type from order_event where order_id = ? order by id")
            .param(id).query(String.class).list();
        var payments = db.sql("select reference,kind,outcome,amount from payment_transaction where order_id=? order by id")
            .param(id).query((rs,row) -> new PaymentView(rs.getString(1),rs.getString(2),rs.getString(3),rs.getBigDecimal(4))).list();
        return new OrderDetail(order,shipments,events,payments);
    }

    List<Task> tasks(long manager) {
        return db.sql("""
            select s.id, s.order_id, w.city, s.status, o.destination from shipment s
            join warehouse_assignment a on a.warehouse_id = s.warehouse_id
            join warehouse w on w.id = s.warehouse_id join customer_order o on o.id = s.order_id
            where a.account_id = ? order by o.created_at desc, s.id
            """).param(manager).query((rs, row) ->
                new Task(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4), rs.getString(5))).list();
    }

    @Transactional
    void advance(long manager, String shipmentId, String expectedStatus) {
        String orderId = db.sql("""
            select s.order_id from shipment s join warehouse_assignment a on a.warehouse_id = s.warehouse_id
            where s.id = ? and a.account_id = ?
            """).params(shipmentId, manager).query(String.class).optional()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Shipment not found."));
        db.sql("select id from customer_order where id = ? for update").param(orderId).query(String.class).single();
        String status = db.sql("select status from shipment where id = ? for update").param(shipmentId)
            .query(String.class).single();
        if (!status.equals(expectedStatus)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Shipment status changed. Refresh before retrying.");
        }
        String next = switch (status) {
            case "READY" -> "PICKING";
            case "PICKING" -> "PACKED";
            case "PACKED" -> "DISPATCHED";
            case "DISPATCHED" -> "DELIVERED";
            default -> throw new ResponseStatusException(HttpStatus.CONFLICT, "Shipment is already delivered.");
        };
        db.sql("update shipment set status = ? where id = ?").params(next, shipmentId).update();
        List<String> states = db.sql("select status from shipment where order_id = ?").param(orderId).query(String.class).list();
        String orderStatus;
        if (states.stream().allMatch("DELIVERED"::equals)) orderStatus = "DELIVERED";
        else if (states.stream().allMatch(this::hasShipped)) orderStatus = "SHIPPED";
        else if (states.stream().anyMatch(this::hasShipped)) orderStatus = "PARTIALLY_SHIPPED";
        else orderStatus = "FULFILMENT_IN_PROGRESS";
        db.sql("update customer_order set status = ? where id = ?").params(orderStatus, orderId).update();
        recordEvent(orderId, manager, "Shipment" + next);
    }

    private boolean hasShipped(String state) {
        return state.equals("DELIVERED") || state.equals("DISPATCHED");
    }

    void recordEvent(String order, long actor, String type) {
        db.sql("insert into order_event (order_id, actor_id, event_type) values (?, ?, ?)")
            .params(order, actor, type).update();
        db.sql("insert into event_outbox (id, order_id, event_type) values (?, ?, ?)")
            .params(UUID.randomUUID().toString(), order, type).update();
    }

    private void lockAccount(long customer) {
        db.sql("select id from account where id = ? for update").param(customer).query(Long.class).single();
    }

    private String encodeDecision(AllocationEngine.Comparison decision) {
        try {
            return json.writeValueAsString(decision);
        } catch (JsonProcessingException error) {
            throw new IllegalStateException("Allocation decision serialization failed", error);
        }
    }

    private double distance(Hub from, Hub to) {
        double lat = Math.toRadians(to.lat() - from.lat());
        double lon = Math.toRadians(to.lon() - from.lon());
        double fraction = Math.pow(Math.sin(lat / 2), 2)
            + Math.cos(Math.toRadians(from.lat())) * Math.cos(Math.toRadians(to.lat())) * Math.pow(Math.sin(lon / 2), 2);
        return 6371 * 2 * Math.asin(Math.sqrt(fraction));
    }
}
