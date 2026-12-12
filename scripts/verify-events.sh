#!/usr/bin/env bash
set -euo pipefail

query() {
    docker compose exec -T mysql sh -c '
        MYSQL_PWD="$MYSQL_PASSWORD" mysql -N -B -u "$MYSQL_USER" "$MYSQL_DATABASE" -e "$1"
    ' mysql "$1"
}

# All committed timeline events must reach the idempotent Kafka inbox.
for attempt in {1..30}; do
    read -r sent received pending < <(query "select
        (select count(*) from event_outbox where published_at is not null),
        (select count(*) from processed_event p join event_outbox o on o.id = p.id),
        (select count(*) from event_outbox where published_at is null)")
    if [[ "$sent" -gt 0 && "$sent" = "$received" && "$pending" = 0 ]]; then
        break
    fi
    sleep 1
done
[[ "$sent" -gt 0 && "$sent" = "$received" ]]
[[ "$(query 'select count(*) from event_outbox where published_at is null')" = 0 ]]
read -r id order_id event_type < <(query 'select id, order_id, event_type from processed_event order by consumed_at limit 1')
# Put a duplicate on the real broker, followed by a new sentinel. Receipt of the
# sentinel proves the listener advanced past the duplicate on the same partition.
sentinel=$(node -p 'crypto.randomUUID()')
printf '%s\n' \
  "{\"id\":\"$id\",\"orderId\":\"$order_id\",\"type\":\"$event_type\",\"createdAt\":\"2026-01-01T00:00:00Z\",\"schemaVersion\":1}" \
  "{\"id\":\"$sentinel\",\"orderId\":\"$order_id\",\"type\":\"IntegrationSentinel\",\"createdAt\":\"2026-01-01T00:00:00Z\",\"schemaVersion\":1}" |
    docker compose exec -T kafka /opt/kafka/bin/kafka-console-producer.sh --bootstrap-server kafka:9092 \
        --topic fulvoryn.order-events.v1
for attempt in {1..30}; do
    [[ "$(query "select count(*) from processed_event where id = '$sentinel'")" = 1 ]] && break
    sleep 1
done
[[ "$(query "select count(*) from processed_event where id = '$sentinel'")" = 1 ]]
[[ "$(query "select count(*) from processed_event where id = '$id'")" = 1 ]]
echo "Kafka integration passed: $sent outbox rows delivered and duplicate event ignored."
