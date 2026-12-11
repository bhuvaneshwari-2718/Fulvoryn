const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { test } = require('node:test');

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

const login = async role => (await api('auth/login', { method: 'POST', body: {
  email: role + '@fulvoryn.example', password: process.env.FULVORYN_DEMO_PASSWORD,
} })).token;

async function stock(admin, sku) {
  const rows = (await api('admin/inventory', { token: admin })).filter(row => row.sku === sku);
  assert.ok(rows.length);
  return rows.reduce((sum, row) => {
    assert.ok(row.reserved >= 0 && row.onHand >= row.reserved);
    return { onHand: sum.onHand + row.onHand, reserved: sum.reserved + row.reserved };
  }, { onHand: 0, reserved: 0 });
}

async function start(customer, sku, payment) {
  await api('shop/cart/' + sku, { token: customer, method: 'PUT', body: { quantity: 2 } });
  const body = { requestId: randomUUID(), destination: 'Mumbai', address: 'Reconciliation test address', payment };
  const checkout = () => api('shop/checkout', { token: customer, method: 'POST', body });
  const [first, duplicate] = await Promise.all([checkout(), checkout()]);
  assert.equal(first.status, 'PAYMENT_PENDING');
  assert.equal(duplicate.id, first.id);
  return { id: first.id, checkout };
}

async function settled(customer, id, expected) {
  const end = Date.now() + 45000;
  do {
    const result = await api('shop/orders/' + id, { token: customer });
    if (result.order.status !== 'PAYMENT_PENDING') {
      assert.equal(result.order.status, expected);
      return result;
    }
    await delay(300);
  } while (Date.now() < end);
  assert.fail('Payment did not reconcile before the test deadline');
}

test('deferred approval captures once, consumes stock, and duplicate cancellation refunds once', async () => {
  const customer = await login('shopper');
  const admin = await login('admin');
  const sku = 'PAD-01';
  const before = await stock(admin, sku);
  const { id, checkout } = await start(customer, sku, 'ASYNC_APPROVE');
  const cancel = status => api('shop/orders/' + id + '/cancel', { token: customer, method: 'POST', status });
  await cancel(409);
  const confirmed = await settled(customer, id, 'CONFIRMED');
  assert.equal(confirmed.payments.length, 1);
  assert.equal((await checkout()).status, 'CONFIRMED');
  assert.deepEqual(await stock(admin, sku), { onHand: before.onHand - 2, reserved: before.reserved });
  const cancellations = await Promise.all([cancel(200), cancel(200)]);
  for (const result of cancellations) {
    assert.equal(result.order.status, 'CANCELLED');
    assert.equal(result.payments.filter(item => item.kind === 'REFUND').length, 1);
  }
  assert.deepEqual(await stock(admin, sku), before);
});

test('missing provider outcome expires the hold once without deducting stock', async () => {
  const customer = await login('shopper');
  const admin = await login('admin');
  const sku = 'FOLDER-01';
  const before = await stock(admin, sku);
  const { id, checkout } = await start(customer, sku, 'ASYNC_TIMEOUT');
  assert.deepEqual(await stock(admin, sku), { onHand: before.onHand, reserved: before.reserved + 2 });
  const timeout = await settled(customer, id, 'PAYMENT_TIMED_OUT');
  assert.deepEqual(timeout.timeline, ['InventoryReserved', 'PaymentPending', 'PaymentTimedOut', 'ReservationExpired', 'InventoryReleased']);
  assert.equal(timeout.payments.length, 1);
  assert.equal(timeout.shipments.length, 0);
  assert.equal((await checkout()).status, 'PAYMENT_TIMED_OUT');
  assert.deepEqual(await stock(admin, sku), before);
});

test('deferred provider decline releases the hold without creating a shipment', async () => {
  const customer = await login('shopper');
  const admin = await login('admin');
  const sku = 'PENCIL-01';
  const before = await stock(admin, sku);
  const { id } = await start(customer, sku, 'ASYNC_DECLINE');
  const decline = await settled(customer, id, 'PAYMENT_FAILED');
  assert.equal(decline.payments[0].outcome, 'DECLINED');
  assert.equal(decline.shipments.length, 0);
  assert.deepEqual(await stock(admin, sku), before);
});
