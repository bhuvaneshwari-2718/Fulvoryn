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
const login = role => api('auth/login', { method: 'POST', body: {
  email: role + '@fulvoryn.example', password: process.env.FULVORYN_DEMO_PASSWORD,
} });

test('administrator account changes revoke tokens and restrict operator account management', async () => {
  const { token: admin } = await login('admin');
  const session = await login('shopper');
  const { token: operations } = await login('operations');
  const route = 'admin/directory/accounts';
  await api(route, { token: operations, status: 403 });
  const account = (await api(route + '?search=shopper%40', { token: admin }))[0];
  const write = enabled => api(route + '/' + account.id, { token: admin, method: 'PUT', status: 204,
    body: { role: 'CUSTOMER', enabled } });
  await write(false);
  try {
    await api('shop/profile', { token: session.token, status: 401 });
    await api('auth/refresh', { method: 'POST', status: 401, body: { refreshToken: session.refreshToken } });
    await api('auth/login', { method: 'POST', status: 401, body: {
      email: 'shopper@fulvoryn.example', password: process.env.FULVORYN_DEMO_PASSWORD,
    } });
  } finally {
    await write(true);
  }
  const active = await login('shopper');
  await api('shop/profile', { token: active.token });
  assert.ok((await api('admin/directory/audit', { token: admin })).some(row => row.resource === 'ACCOUNT'));
});

test('catalog and warehouse changes are visible, auditable and preserve prior records', async () => {
  const { token: admin } = await login('admin');
  const sku = 'DEMO-' + randomUUID().slice(0, 8).toUpperCase();
  const product = { name: 'Traceable demo product', category: 'Integration test', description: 'Catalog directory test',
    price: 250.25, enabled: true };
  await api('admin/directory/products', { token: admin, method: 'POST', status: 201, body: { sku, product } });
  try {
    assert.equal((await api('catalog/' + sku)).price, 250.25);
    assert.ok((await api('catalog/categories')).includes(product.category));
  } finally {
    await api('admin/directory/products/' + sku, { token: admin, method: 'PUT', status: 204,
      body: { ...product, enabled: false } });
  }
  await api('catalog/' + sku, { status: 404 });
  const warehouse = (await api('admin/directory/warehouses', { token: admin })).find(row => row.city === 'Delhi');
  const write = capacity => api('admin/directory/warehouses/' + warehouse.id, { token: admin, method: 'PUT',
    status: 204, body: { capacity, shipping: warehouse.shipping, online: warehouse.online } });
  await write(warehouse.capacity + 1);
  try {
    assert.equal((await api('admin/directory/warehouses', { token: admin })).find(row => row.id === warehouse.id).capacity,
      warehouse.capacity + 1);
  } finally {
    await write(warehouse.capacity);
  }
});

test('administrators can replace warehouse assignments and existing sessions observe the new scope', async () => {
  const { token: admin } = await login('admin');
  const { token: mumbai } = await login('warehouse');
  const { token: ops } = await login('operations');
  const accounts = await api('admin/directory/accounts?search=warehouse%40', { token: admin });
  const account = accounts.find(row => row.email === 'warehouse@fulvoryn.example');
  const path = 'admin/directory/accounts/' + account.id + '/warehouses';
  const original = await api(path, { token: admin });
  const put = (token, warehouseIds, status = 200) => api(path, { token, method: 'PUT', body: { warehouseIds }, status });
  await put(ops, [5], 403);
  await put(admin, [9999], 400);
  await put(admin, [5]);
  try {
    const stock = (await api('warehouse/inventory', { token: mumbai })).stock;
    assert.ok(stock.length > 0 && stock.every(row => row.city === 'Delhi'));
    const changes = await api('admin/directory/audit', { token: admin });
    assert.ok(changes.some(row => row.identifier === String(account.id) && row.summary.startsWith('Warehouse assignments')));
  } finally {
    await put(admin, original);
  }
});
