const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');

const base = process.env.FULVORYN_URL || 'http://127.0.0.1:8080';
const password = process.env.FULVORYN_DEMO_PASSWORD;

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

test('warehouse scope rejects an unassigned task identifier', async () => {
  assert.ok(password, 'Set FULVORYN_DEMO_PASSWORD for the demo warehouse account.');
  const manager = await api('auth/login', { method: 'POST', body: { email: 'warehouse@fulvoryn.example', password } });
  const tasks = await api('warehouse/tasks', { token: manager.token });
  assert.ok(tasks.every(task => task.city === 'Mumbai'));
  await api('warehouse/tasks/' + randomUUID() + '/advance', {
    token: manager.token, method: 'POST', body: { status: 'READY' }, status: 404,
  });
});
