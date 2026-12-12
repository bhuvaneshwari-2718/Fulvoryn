#!/usr/bin/env bash
set -euo pipefail

query() {
    docker compose exec -T mysql sh -c '
        MYSQL_PWD="$MYSQL_PASSWORD" mysql -N -B -u "$MYSQL_USER" "$MYSQL_DATABASE" -e "$1"
    ' mysql "$1"
}

order_id=$(query 'select order_id from processed_event order by consumed_at limit 1')
[[ -n "$order_id" ]]
# An unsupported schema must be quarantined without blocking the following record.
poison=$(node -p 'crypto.randomUUID()')
after_poison=$(node -p 'crypto.randomUUID()')
printf '%s\n' \
  "{\"id\":\"$poison\",\"orderId\":\"$order_id\",\"type\":\"UnsupportedSchema\",\"createdAt\":\"2026-01-01T00:00:00Z\",\"schemaVersion\":99}" \
  "{\"id\":\"$after_poison\",\"orderId\":\"$order_id\",\"type\":\"AfterDeadLetter\",\"createdAt\":\"2026-01-01T00:00:00Z\",\"schemaVersion\":1}" |
    docker compose exec -T kafka /opt/kafka/bin/kafka-console-producer.sh --bootstrap-server kafka:9092 \
        --topic fulvoryn.order-events.v1
for attempt in {1..30}; do
    [[ "$(query "select count(*) from processed_event where id = '$after_poison'")" = 1 ]] && break
    sleep 1
done
[[ "$(query "select count(*) from processed_event where id = '$after_poison'")" = 1 ]]
[[ "$(query "select count(*) from processed_event where id = '$poison'")" = 0 ]]
dead_letters=$(mktemp)
trap 'rm -f "$dead_letters"' EXIT
# The console consumer times out after reading all currently available records.
docker compose exec -T kafka /opt/kafka/bin/kafka-console-consumer.sh --bootstrap-server kafka:9092 \
    --topic fulvoryn.order-events.v1.DLT --from-beginning --timeout-ms 5000 >"$dead_letters"
grep -Fq "$poison" "$dead_letters"
echo "Kafka failure injection passed: invalid schema quarantined and subsequent event applied."
