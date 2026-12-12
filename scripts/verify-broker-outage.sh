#!/usr/bin/env bash
set -euo pipefail

: "${COMPOSE_PROJECT_NAME:?Set a disposable Compose project for the broker outage check.}"
: "${FULVORYN_URL:?Set the isolated project HTTP URL.}"

query() {
    docker compose exec -T mysql sh -c '
        MYSQL_PWD="$MYSQL_PASSWORD" mysql -N -B -u "$MYSQL_USER" "$MYSQL_DATABASE" -e "$1"
    ' mysql "$1"
}

trap 'docker compose start kafka >/dev/null' EXIT
docker compose stop kafka >/dev/null
order=$(node --input-type=module <<'JS'
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
const base = process.env.FULVORYN_URL;
const api = async (path, method, body, token, status = 200) => {
    const r = await fetch(base + '/api/' + path, {method, headers:{
        ...(body && {'Content-Type':'application/json'}), ...(token && {Authorization:'Bearer '+token}),
    }, body: body && JSON.stringify(body)});
    const text = await r.text();
    assert.equal(r.status,status,path+': '+text);
    return JSON.parse(text);
};
const signup = await api('auth/register','POST',{email:crypto.randomUUID()+'@example.test',password:'BrokerOutageTest2026!'},null,201);
const token = signup.token;
await api('shop/cart/INDEX-01','PUT',{quantity:1},token);
const body = {requestId:crypto.randomUUID(),destination:'Mumbai',address:'Test only',payment:'ASYNC_APPROVE'};
const pending = await api('shop/checkout','POST',body,token);
assert.equal(pending.status,'PAYMENT_PENDING');
const deadline = Date.now()+25000;
let order;
do {
    order = await api('shop/orders/'+pending.id,'GET',null,token);
    if (order.order.status !== 'PAYMENT_PENDING') break;
    await delay(300);
} while (Date.now() < deadline);
assert.equal(order.order.status,'CONFIRMED');
assert.equal(order.payments.length,1);
assert.equal(order.shipments.length,1);
assert.equal((await api('shop/checkout','POST',body,token)).id,pending.id);
console.log(pending.id);
JS
)
[[ "$order" =~ ^[0-9a-f-]{36}$ ]]
[[ "$(query "select count(*) from event_outbox where order_id='$order' and published_at is null")" -gt 0 ]]
docker compose up -d --wait --wait-timeout 70 kafka >/dev/null
trap - EXIT
for attempt in {1..40}; do
    read -r sent received pending < <(query "select
        (select count(*) from event_outbox where order_id='$order' and published_at is not null),
        (select count(*) from processed_event where order_id='$order'),
        (select count(*) from event_outbox where order_id='$order' and published_at is null)")
    [[ "$sent" -gt 0 && "$sent" = "$received" && "$pending" = 0 ]] && break
    sleep 1
done
[[ "$sent" -gt 0 && "$sent" = "$received" && "$pending" = 0 ]]
charge_count=$(query "select count(*) from payment_transaction where order_id='$order' and kind='CHARGE'")
[[ "$charge_count" = 1 ]]
echo "Broker outage recovery passed: payment settled during downtime and $received events reached the inbox after recovery."
