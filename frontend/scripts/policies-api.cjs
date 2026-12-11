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
  const text = await response.text();
  assert.equal(response.status, status, path + ': ' + text);
  return text ? JSON.parse(text) : null;
}
const login = async role => (await api('auth/login', { method: 'POST', body: {
  email: role + '@fulvoryn.example', password: process.env.FULVORYN_DEMO_PASSWORD,
} })).token;

test('checkout pins the production policy and promise while operations can inspect historical decisions', async () => {
  const admin = await login('admin');
  const operations = await login('operations');
  const shopper = await login('shopper');
  const route = 'admin/allocation-policies';
  const original = (await api(route, { token: admin })).active;
  const change = {
    expectedVersion: original.version, strategy: 'FASTEST', costWeight: 20, speedWeight: 70,
    splitWeight: 10, maximumDays: 1, reason: 'One-day policy integration case',
  };
  await api(route, { token: operations, method: 'POST', body: change, status: 403 });
  await api(route, { token: admin, method: 'POST', body: { ...change, costWeight: 40 }, status: 400 });
  const policy = await api(route, { token: admin, method: 'POST', body: change, status: 201 });
  try {
    await api(route, { token: admin, method: 'POST', body: change, status: 409 });
    await api('shop/cart/PEN-01', { token: shopper, method: 'PUT', body: { quantity: 1 } });
    const quote = await api('shop/delivery-quote?destination=Mumbai&maximumDays=2', { token: shopper });
    assert.equal(quote.policyVersion, policy.version);
    assert.equal(quote.deliveryLimitDays, 1);
    assert.equal(quote.estimatedDays, 1);
    const order = await api('shop/checkout', { token: shopper, method: 'POST', body: {
      requestId: randomUUID(), destination: 'Mumbai', address: 'Policy integration address', payment: 'APPROVE', maximumDays: 2,
    } });
    assert.ok(Date.parse(order.promisedDeliveryAt) > Date.now());
    const inspect = 'operations/allocation/' + order.id;
    await api(inspect, { token: shopper, status: 403 });
    const decision = await api(inspect, { token: operations });
    assert.equal(decision.policy.version, policy.version);
    assert.equal(decision.promisedDeliveryAt, order.promisedDeliveryAt);
    assert.ok(decision.allocation.candidates.some(candidate => candidate.status === 'Exceeds delivery limit'));
    assert.deepEqual(decision.allocation.decisions.find(item => item.strategy === policy.strategy)
      .shipments.map(item => item.warehouse), ['Mumbai']);
    const restored = await api(route, { token: admin, method: 'POST', status: 201, body: {
      ...original, expectedVersion: policy.version, reason: 'Restore original policy settings',
    } });
    assert.notEqual(restored.version, decision.policy.version);
    assert.equal((await api(inspect, { token: operations })).policy.version, policy.version);
    assert.ok((await api(route, { token: admin })).versions.some(item => item.version === policy.version));
    await api('shop/orders/' + order.id + '/cancel', { token: shopper, method: 'POST' });
  } finally {
    if ((await api(route, { token: admin })).active.version === policy.version) {
      await api(route, { token: admin, method: 'POST', status: 201, body: {
        ...original, expectedVersion: policy.version, reason: 'Restore original policy settings',
      } });
    }
  }
});
