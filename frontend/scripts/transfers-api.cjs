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

test('stock transfers debit only the assigned source and concurrent receipts credit the destination once', async () => {
  const source = await login('warehouse');
  const destination = await login('delhi-warehouse');
  const inventory = token => api('warehouse/inventory', { token });
  const sku = 'PEN-01';
  const available = workspace => workspace.stock.find(row => row.sku === sku).available;
  const sourceBefore = await inventory(source);
  const destinationBefore = await inventory(destination);
  assert.ok(sourceBefore.stock.every(row => row.city === 'Mumbai'));
  assert.ok(destinationBefore.stock.every(row => row.city === 'Delhi'));
  const body = {
    requestId: randomUUID(), source: sourceBefore.stock[0].warehouseId,
    destination: destinationBefore.stock[0].warehouseId, sku, quantity: 2,
  };
  const dispatch = (token, data, status = 200) =>
    api('warehouse/transfers', { token, method: 'POST', body: data, status });
  await dispatch(destination, body, 404);
  await dispatch(source, { ...body, requestId: randomUUID(), quantity: 100000 }, 409);
  const [first, duplicate] = await Promise.all([dispatch(source, body), dispatch(source, body)]);
  assert.equal(duplicate.id, first.id);
  assert.equal(first.receivedAt, null);
  assert.equal(available(await inventory(source)), available(sourceBefore) - 2);
  assert.equal(available(await inventory(destination)), available(destinationBefore));
  const receive = (token, status = 200) =>
    api('warehouse/transfers/' + first.id + '/receive', { token, method: 'PUT', status });
  await receive(source, 404);
  const received = await Promise.all([receive(destination), receive(destination)]);
  assert.ok(received[0].receivedAt);
  assert.equal(received[0].receivedAt, received[1].receivedAt);
  assert.equal(available(await inventory(destination)), available(destinationBefore) + 2);
});
