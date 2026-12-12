const assert = require('node:assert/strict');
const { test } = require('node:test');
const { execFileSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');

const base = process.env.FULVORYN_URL || 'http://127.0.0.1:8080';
async function api(path, { token, method = 'GET', body, status = 200 } = {}) {
  const response = await fetch(base + '/api/' + path, {
    method,
    headers: { ...(token && { Authorization: 'Bearer ' + token }),
      ...(body !== undefined && { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  assert.equal(response.status, status, path + ': ' + text);
  return text ? JSON.parse(text) : null;
}
const login = async role => (await api('auth/login', { method:'POST',body:{
  email: role+'@fulvoryn.example', password:process.env.FULVORYN_DEMO_PASSWORD,
} })).token;

async function until(check) {
  const stop = Date.now()+30000;
  do {
    const value = await check();
    if (value) return value;
    await delay(300);
  } while (Date.now()<stop);
  assert.fail('Timed out waiting for Kafka delivery');
}

function send(topic, ...events) {
  execFileSync('docker', ['compose','exec','-T','kafka','/opt/kafka/bin/kafka-console-producer.sh',
    '--bootstrap-server','kafka:9092','--topic',topic],
  {input:events.map(event => JSON.stringify(event)).join('\n')+'\n',timeout:20000});
}

test('stock alert delivery is correlated, consumed once and reflected in analytics', async () => {
  const admin = await login('admin');
  const ops = await login('operations');
  const sku = 'JUG-01';
  const stock = (await api('operations/inventory?search='+sku,{token:ops})).find(row => row.city==='Mumbai');
  const key = stock.warehouseId+':'+sku;
  const feed = () => api('operations/stock-alert-events',{token:ops});
  const older = new Set((await feed()).map(row => row.eventId));
  const path = 'admin/inventory/'+stock.warehouseId+'/'+sku;
  const adjust = (expectedQuantity,quantity) => api(path,{token:admin,method:'PUT',status:204,
    body:{expectedQuantity,quantity,reason:'Kafka alert test'}});
  const low = stock.reserved + 3;
  await adjust(stock.onHand,low);
  let opened;
  try {
    opened = await until(async () => (await feed()).find(row =>
      row.correlationId===key && row.type==='OPENED' && !older.has(row.eventId)));
    const metrics = await api('operations/analytics',{token:ops});
    assert.ok(metrics.lowStockItems>0 && metrics.captured>=0 && metrics.deliveriesMeasured>=metrics.deliveriesOnTime);
    assert.ok((await api('admin/analytics',{token:admin})).lowStockItems>0);
    await api('admin/analytics',{token:ops,status:403});
    send('fulvoryn.stock-alerts.v1',{id:opened.eventId,warehouseId:stock.warehouseId,sku,type:'OPENED',
      available:opened.available,createdAt:opened.consumedAt,schemaVersion:1});
  } finally {
    await adjust(low,stock.onHand);
  }
  await until(async () => (await feed()).find(row =>
    row.correlationId===key && row.type==='RESOLVED' && !older.has(row.eventId)));
  const copies = (await feed()).filter(row => row.eventId===opened.eventId);
  assert.equal(copies.length,1);
  assert.equal(copies[0].consumedAt,opened.consumedAt);
});

test('dead-letter replay is admin-only, audited and limited to original outbox records', async () => {
  const admin = await login('admin');
  const ops = await login('operations');
  const orders = await api('operations/orders',{token:ops});
  assert.ok(orders.length>0);
  const orderId = orders[0].id;
  const traces = () => api('operations/events/'+orderId,{token:ops});
  const event = await until(async () => (await traces()).find(row => row.consumedAt));
  const nonexistent = randomUUID();
  const before = new Set((await api('admin/dead-letters',{token:admin})).map(row => row.id));
  send('fulvoryn.order-events.v1',...[event.eventId,nonexistent].map(id => ({
    id,orderId,type:'UnsupportedSchema',createdAt:event.createdAt,schemaVersion:99,
  })));
  const [letter, unrecognized] = await until(async () => {
    const records = (await api('admin/dead-letters',{token:admin})).filter(row => !before.has(row.id));
    const match = records.find(row => row.payload?.includes(event.eventId));
    const unknown = records.find(row => row.payload?.includes(nonexistent));
    return match && unknown && [match,unknown];
  });
  const route = id => 'admin/dead-letters/'+id+'/replay';
  await api(route(letter.id),{token:ops,method:'PUT',status:403});
  await api(route(unrecognized.id),{token:admin,method:'PUT',status:409});
  await api(route(letter.id),{token:admin,method:'PUT',status:204});
  await api(route(letter.id),{token:admin,method:'PUT',status:204});
  const later = await until(async () => (await traces()).find(row =>
    row.eventId===event.eventId && row.publishedAt && row.publishedAt>event.publishedAt));
  assert.equal(later.consumedAt,event.consumedAt);
  assert.equal(later.correlationId,orderId);
  assert.ok((await api('admin/dead-letters',{token:admin})).find(row => row.id===letter.id).replayedAt);
});
