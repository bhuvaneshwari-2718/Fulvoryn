package com.fulvoryn.commerce;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fulvoryn.allocation.AllocationEngine.Strategy;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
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
class AllocationPolicies {
    private final JdbcClient db;
    private final ObjectMapper json;

    AllocationPolicies(JdbcClient db, ObjectMapper json) {
        this.db = db;
        this.json = json;
    }

    record Policy(long version, Strategy strategy, int costWeight, int speedWeight, int splitWeight,
                  Integer maximumDays, String reason, Instant publishedAt) {
        Integer effectiveLimit(Integer requested) {
            if (maximumDays == null) return requested;
            return requested == null ? maximumDays : Math.min(requested,maximumDays);
        }
    }
    record History(Policy active, List<Policy> versions) {}
    record Change(@Positive long expectedVersion, @NotNull Strategy strategy,
                  @Min(0) @Max(100) int costWeight, @Min(0) @Max(100) int speedWeight,
                  @Min(0) @Max(100) int splitWeight, @Min(1) @Max(30) Integer maximumDays,
                  @NotBlank @Size(max=255) String reason) {}
    record Inspection(String id, String status, Instant promisedDeliveryAt, Integer deliveryLimitDays,
                      Policy policy, JsonNode allocation) {}

    Policy active() {
        return db.sql("""
            select p.* from allocation_policy p join active_allocation_policy a on a.policy_version=p.version where a.id=1
            """).query(this::policy).single();
    }

    @GetMapping("/api/admin/allocation-policies")
    @Transactional(readOnly=true)
    History history() {
        return new History(active(),db.sql("select * from allocation_policy order by version desc limit 100")
            .query(this::policy).list());
    }

    @PostMapping("/api/admin/allocation-policies")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    Policy publish(@AuthenticationPrincipal Jwt principal,@Valid @RequestBody Change body) {
        if (body.costWeight()+body.speedWeight()+body.splitWeight() != 100) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Policy weights must total 100.");
        }
        long current = db.sql("select policy_version from active_allocation_policy where id=1 for update")
            .query(Long.class).single();
        if (current != body.expectedVersion()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,"The active allocation policy changed. Reload before publishing.");
        }
        db.sql("""
            insert into allocation_policy (strategy,cost_weight,speed_weight,split_weight,maximum_days,change_reason,published_by)
            values (?,?,?,?,?,?,?)
            """).params(List.of(body.strategy().name(),body.costWeight(),body.speedWeight(),body.splitWeight()))
                .param(body.maximumDays()).param(body.reason().strip()).param(Long.parseLong(principal.getSubject())).update();
        db.sql("update active_allocation_policy set policy_version=last_insert_id() where id=1").update();
        return active();
    }

    @GetMapping("/api/operations/allocation/{order}")
    @Transactional(readOnly=true)
    Inspection inspection(@PathVariable UUID order) {
        record Stored(String status, Long version, Integer limit, Instant promised, String decision) {}
        var stored = db.sql("""
            select status,policy_version,delivery_limit_days,promised_delivery_at,decision from customer_order where id=?
            """).param(order.toString()).query((rs,row) -> new Stored(rs.getString(1), rs.getObject(2,Long.class),
                rs.getObject(3,Integer.class),instant(rs,4),rs.getString(5))).optional()
            .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,"Order not found."));
        Policy policy = stored.version() == null ? null :
            db.sql("select * from allocation_policy where version=?").param(stored.version()).query(this::policy).single();
        try {
            return new Inspection(order.toString(),stored.status(),stored.promised(),stored.limit(),policy,
                                  json.readTree(stored.decision()));
        } catch (com.fasterxml.jackson.core.JsonProcessingException error) {
            throw new IllegalStateException("Stored allocation decision could not be read.",error);
        }
    }

    private Policy policy(ResultSet rs,int row) throws SQLException {
        return new Policy(rs.getLong("version"),Strategy.valueOf(rs.getString("strategy")),rs.getInt("cost_weight"),
            rs.getInt("speed_weight"),rs.getInt("split_weight"),rs.getObject("maximum_days",Integer.class),
            rs.getString("change_reason"),rs.getTimestamp("published_at").toInstant());
    }

    private static Instant instant(ResultSet rs,int position) throws SQLException {
        var value = rs.getTimestamp(position);
        return value == null ? null : value.toInstant();
    }
}
