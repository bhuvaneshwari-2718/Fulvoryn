package com.fulvoryn.commerce;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Instant;
import java.util.concurrent.TimeUnit;
import org.apache.kafka.clients.admin.NewTopic;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.config.TopicBuilder;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.transaction.annotation.Transactional;

@Configuration
@EnableScheduling
class OrderEvents {
    private static final String TOPIC = "fulvoryn.order-events.v1";
    private final JdbcClient db;
    private final KafkaTemplate<String, String> kafka;
    private final ObjectMapper json;

    record Envelope(String id, String orderId, String type, Instant createdAt, int schemaVersion) {}

    OrderEvents(JdbcClient db, KafkaTemplate<String, String> kafka, ObjectMapper json) {
        this.db = db;
        this.kafka = kafka;
        this.json = json;
    }

    @Bean
    NewTopic fulfilmentEvents() {
        return TopicBuilder.name(TOPIC).partitions(1).replicas(1).build();
    }

    @Scheduled(fixedDelay = 2000)
    @Transactional
    public void publish() throws Exception {
        var pending = db.sql("""
            select id, order_id, event_type, created_at from event_outbox where published_at is null
            order by created_at, id limit 20 for update skip locked
            """).query((rs, index) -> new Envelope(rs.getString(1), rs.getString(2), rs.getString(3),
                                                   rs.getTimestamp(4).toInstant(), 1)).list();
        for (Envelope event : pending) {
            kafka.send(TOPIC, event.orderId(), json.writeValueAsString(event)).get(6, TimeUnit.SECONDS);
            db.sql("update event_outbox set published_at = current_timestamp(6) where id = ?").param(event.id()).update();
        }
    }

    @KafkaListener(topics = TOPIC, groupId = "fulvoryn-event-inbox")
    public void consume(String message) throws JsonProcessingException {
        Envelope event = json.readValue(message, Envelope.class);
        if (event.schemaVersion() != 1) throw new IllegalArgumentException("Unsupported order event version.");
        db.sql("""
            insert into processed_event (id, order_id, event_type) values (?, ?, ?)
            on duplicate key update id = id
            """).params(event.id(), event.orderId(), event.type()).update();
    }
}
