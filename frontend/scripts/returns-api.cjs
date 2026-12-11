const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');

const base = process.env.FULVORYN_URL || 'http://127.0.0.1:8080';
async function api(path, { token, method = 'GET', body, status = 200 } = {}) {
  const response = await fetch(base + '/api/' + path, {
    method,
    headers: { ...(token && { Authorization: 'Bearer ' + token }),
      ...(body !== undefined && { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  assert.equal(response.status, status, path);
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}
const login = role => api('auth/login', { method: 'POST', body: {
  email: role + '@fulvoryn.example', password: process.env.FULVORYN_DEMO_PASSWORD,
} });

test('delivered units can be returned once and refunded independently of shipping', async () => {
  const { token: customer } = await login('shopper');
  const { token: manager } = await login('warehouse');
  const { token: admin } = await login('admin');
  const sku = 'JOURNAL-02';
  await api('shop/cart/' + sku, { token: customer, method: 'PUT', body: { quantity: 2 } });
  const order = await api('shop/checkout', { token: customer, method: 'POST', body: {
    requestId: randomUUID(), destination: 'Mumbai', address: 'Sample return address', payment: 'APPROVE',
  } });
  const orderPath = 'shop/orders/' + order.id;
  const returns = orderPath + '/returns';
  const body = { sku, quantity: 1, reason: 'Test return' };
  await api(returns, { token: customer, method: 'POST', status: 409, body });
  const shipments = (await api(orderPath, { token: customer })).shipments;
  assert.equal(shipments.length, 1);
  assert.equal(shipments[0].city, 'Mumbai');
  for (const status of ['READY','PICKING','PACKED','DISPATCHED']) {
    await api('warehouse/tasks/' + shipments[0].id + '/advance', {
      token: manager, method: 'POST', body: { status },
    });
  }
  const requested = await api(returns, { token: customer, method: 'POST', status: 201, body });
  assert.equal(requested.status, 'REQUESTED');
  await api(returns, { token: customer, method: 'POST', status: 409, body: { ...body, quantity: 2 } });
  const resolve = 'admin/returns/' + requested.id;
  await api(resolve, { token: customer, method: 'PUT', status: 403, body: { resolution: 'RECEIVE' } });
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const result = await api(resolve, { token: admin, method: 'PUT', body: { resolution: 'RECEIVE' } });
    assert.equal(result.status, 'REFUNDED');
  }
  const detail = await api(orderPath, { token: customer });
  const refunds = detail.payments.filter(item => item.kind === 'REFUND');
  assert.equal(refunds.length, 1);
  assert.equal(refunds[0].amount, order.merchandise / 2);
  assert.equal((await api(returns, { token: customer })).lines[0].returnable, 1);
});
