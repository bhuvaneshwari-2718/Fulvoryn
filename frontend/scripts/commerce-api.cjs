const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');

const base = process.env.FULVORYN_URL || 'http://127.0.0.1:8080';
const password = process.env.FULVORYN_DEMO_PASSWORD;
let unassignedShipment;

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

async function customer() {
  const session = await api('auth/register', {
    method: 'POST', body: { email: randomUUID() + '@example.test', password: 'IntegrationTest2026!' }, status: 201,
  });
  return session.token;
}

const cart = (token, sku, quantity) => api('shop/cart/' + sku, { token, method: 'PUT', body: { quantity } });
const checkout = (token, payment, status = 200, requestId = randomUUID()) =>
  api('shop/checkout', { token, method: 'POST', status, body: { requestId, destination: 'Mumbai',
    address: 'Fictional integration address', payment } });

test('catalog search returns MySQL product records with server prices', async () => {
  const result = await api('catalog?search=backpack&category=Carry');
  assert.equal(result.matchingProducts, 1);
  assert.equal(result.products[0].sku, 'FIELD-01');
  assert.equal(result.products[0].price, 2390);
});

test('anonymous, wrong-role and cross-customer requests are denied', async () => {
  await api('shop/cart', { status: 401 });
  const user = await customer();
  await api('warehouse/tasks', { token: user, status: 403 });
  await cart(user, 'FIELD-01', 1);
  const order = await checkout(user, 'DECLINE');
  const other = await customer();
  await api('shop/orders/' + order.id, { token: other, status: 404 });
  await api('shop/orders/' + order.id + '/returns', { token: other, status: 404 });
  await api('shop/cart/FIELD-01', { token: user, method: 'PUT', body: { quantity: -1 }, status: 400 });
  assert.equal((await api('shop/orders/' + order.id, { token: user })).order.status, 'PAYMENT_FAILED');
});

test('decline restores inventory, successful checkout splits, replay does not duplicate order', async () => {
  const user = await customer();
  await cart(user, 'TOTE-01', 45);
  const declined = await checkout(user, 'DECLINE');
  assert.equal(declined.status, 'PAYMENT_FAILED');
  assert.deepEqual((await api('shop/orders/' + declined.id, { token: user })).timeline,
    ['InventoryReserved', 'PaymentFailed', 'InventoryReleased']);
  assert.equal((await api('shop/cart', { token: user }))[0].quantity, 45);
  const idempotencyKey = randomUUID();
  const approved = await checkout(user, 'APPROVE', 200, idempotencyKey);
  assert.equal(approved.status, 'CONFIRMED');
  assert.equal(approved.merchandise, 45 * 690);
  assert.equal((await checkout(user, 'APPROVE', 200, idempotencyKey)).id, approved.id);
  const order = await api('shop/orders/' + approved.id, { token: user });
  assert.ok(order.shipments.length > 1);
  unassignedShipment = order.shipments.find(shipment => shipment.city !== 'Mumbai');
  assert.ok(unassignedShipment);
  assert.deepEqual(await api('shop/cart', { token: user }), []);
});

test('concurrent checkouts cannot oversell the same network stock', async () => {
  const first = await customer();
  const second = await customer();
  await Promise.all([cart(first, 'MUG-01', 35), cart(second, 'MUG-01', 35)]);
  const requests = await Promise.all([first, second].map(token => fetch(base + '/api/shop/checkout', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ requestId: randomUUID(), destination: 'Delhi', address: 'Concurrency test address', payment: 'APPROVE' }),
  })));
  assert.deepEqual(requests.map(response => response.status).sort(), [200, 409]);
});

test('warehouse scope rejects another warehouse’s existing shipment', async () => {
  assert.ok(password, 'Set FULVORYN_DEMO_PASSWORD for the demo warehouse account.');
  const manager = await api('auth/login', { method: 'POST', body: { email: 'warehouse@fulvoryn.example', password } });
  const tasks = await api('warehouse/tasks', { token: manager.token });
  assert.ok(tasks.every(task => task.city === 'Mumbai'));
  assert.ok(unassignedShipment);
  assert.ok(!tasks.some(task => task.id === unassignedShipment.id));
  await api('warehouse/tasks/' + unassignedShipment.id + '/advance', {
    token: manager.token, method: 'POST', body: { status: 'READY' }, status: 404,
  });
});

test('administrator adjustment is scoped, atomic and auditable', async () => {
  const user = await customer();
  await api('admin/inventory', { token: user, status: 403 });
  const admin = await api('auth/login', { method: 'POST', body: { email: 'admin@fulvoryn.example', password } });
  const token = admin.token;
  const rows = await api('admin/inventory', { token });
  const stock = rows.find(row => row.city === 'Delhi' && row.sku === 'JOURNAL-01');
  assert.ok(stock);
  const uri = 'admin/inventory/' + stock.warehouse + '/' + stock.sku;
  const body = { expectedQuantity: stock.onHand, quantity: stock.onHand > 3 ? 3 : 4, reason: 'Integration stock count' };
  await api(uri, { token, method: 'PUT', body, status: 204 });
  await api(uri, { token, method: 'PUT', body, status: 409 });
  const audit = await api('admin/inventory/audit', { token });
  assert.deepEqual([audit[0].sku, audit[0].previousQuantity, audit[0].newQuantity, audit[0].reason],
    [stock.sku, stock.onHand, body.quantity, body.reason]);
  const low = await api('admin/inventory?lowOnly=true', { token });
  assert.equal(low.some(row => row.warehouse === stock.warehouse && row.sku === stock.sku), body.quantity <= 3);
});

test('catalog parents and stocked variants are independently addressable', async () => {
  const catalog = await api('catalog');
  assert.equal(catalog.matchingProducts, 30);
  const selected = await api('catalog/FIELD-02');
  assert.equal(selected.family, 'FIELD-01');
  assert.deepEqual(selected.variants.map(variant => variant.sku), ['FIELD-01', 'FIELD-02']);
  assert.ok(selected.variants.every(variant => variant.available > 0));
  const token = await customer();
  assert.equal((await cart(token, 'FIELD-02', 1))[0].sku, 'FIELD-02');
});

test('customer profile, wishlist and address mutations persist and are owner scoped', async () => {
  const token = await customer();
  const other = await customer();
  const profile = await api('shop/profile', { token, method: 'PUT', body: { displayName: 'Test Customer' } });
  assert.equal(profile.displayName, (await api('shop/profile', { token })).displayName);
  await api('shop/wishlist/FIELD-02', { token, method: 'PUT', status: 204 });
  await api('shop/wishlist/FIELD-02', { token, method: 'PUT', status: 204 });
  assert.deepEqual((await api('shop/wishlist', { token })).map(item => item.sku), ['FIELD-02']);
  assert.deepEqual(await api('shop/wishlist', { token: other }), []);
  await api('shop/wishlist/FIELD-02', { token, method: 'DELETE', status: 204 });
  assert.deepEqual(await api('shop/wishlist', { token }), []);
  const input = { label: 'Home', city: 'Mumbai', address: 'Fictional address' };
  const saved = await api('shop/addresses', { token, method: 'POST', body: input, status: 201 });
  const path = 'shop/addresses/' + saved.id;
  assert.deepEqual(await api('shop/addresses', { token: other }), []);
  await api(path, { token: other, method: 'PUT', body: input, status: 404 });
  await api(path, { token: other, method: 'DELETE', status: 404 });
  assert.equal((await api(path, { token, method: 'PUT', body: { ...input, label: 'Studio' } })).label, 'Studio');
  await api(path, { token, method: 'DELETE', status: 204 });
  assert.deepEqual(await api('shop/addresses', { token }), []);
});

test('delivery preview, timeout compensation and pre-pick cancellation use the same stock and payment ledger', async () => {
  const token = await customer();
  await cart(token, 'ESPRESSO-01', 45);
  const quote = await api('shop/delivery-quote?destination=Mumbai', { token });
  assert.deepEqual(quote.unfulfilled, {});
  assert.ok(quote.shipmentCount > 1);
  const timeout = await checkout(token, 'TIMEOUT');
  const timedOut = await api('shop/orders/' + timeout.id, { token });
  assert.equal(timeout.status, 'PAYMENT_TIMED_OUT');
  assert.equal(timedOut.payments[0].outcome, 'TIMED_OUT');
  assert.deepEqual(timedOut.timeline, ['InventoryReserved', 'PaymentTimedOut', 'InventoryReleased']);
  const approved = await checkout(token, 'APPROVE');
  assert.equal(approved.shipping, quote.shipping);
  const path = 'shop/orders/' + approved.id + '/cancel';
  const cancelled = await api(path, { token, method: 'POST' });
  assert.equal(cancelled.order.status, 'CANCELLED');
  assert.ok(cancelled.shipments.every(shipment => shipment.status === 'CANCELLED'));
  assert.deepEqual(cancelled.payments.map(payment => payment.kind), ['CHARGE', 'REFUND']);
  assert.equal(cancelled.payments[0].amount, cancelled.payments[1].amount);
  const repeated = await api(path, { token, method: 'POST' });
  assert.equal(repeated.payments.length, 2);
  await cart(token, 'ESPRESSO-01', 45);
  assert.equal((await checkout(token, 'APPROVE')).status, 'CONFIRMED');
});
