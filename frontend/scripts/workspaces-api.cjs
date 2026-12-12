const assert = require('node:assert/strict');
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

test('operations finds orders and shipments with role-scoped details', async () => {
  const operations = await login('operations');
  const warehouse = await login('warehouse');
  const shipments = await api('operations/shipments?search=Mumbai&status=DELIVERED', { token: operations });
  assert.ok(shipments.length > 0);
  const shipment = shipments[0];
  assert.equal(shipment.city, 'Mumbai');
  const results = await api('operations/orders?search=' + shipment.orderId + '&status=DELIVERED', { token: operations });
  assert.deepEqual(results.map(row => row.id), [shipment.orderId]);
  const detail = await api('operations/orders/' + shipment.orderId, { token: operations });
  assert.ok(detail.shipments.some(row => row.id === shipment.id));
  assert.equal(detail.order.status, 'DELIVERED');
  await api('operations/orders/' + shipment.orderId, { token: warehouse, status: 403 });
});

test('inventory changes produce scoped movement history and alerts that close when replenished', async () => {
  const admin = await login('admin');
  const operations = await login('operations');
  const mumbai = await login('warehouse');
  const delhi = await login('delhi-warehouse');
  const sku = 'BOTTLE-01';
  const records = await api('operations/inventory?search=' + sku, { token: operations });
  const stock = records.find(row => row.city === 'Mumbai');
  assert.ok(stock.onHand - stock.reserved > 3);
  const path = 'admin/inventory/' + stock.warehouseId + '/' + sku;
  const adjust = (expectedQuantity, quantity) => api(path, { token: admin, method: 'PUT', status: 204,
    body: { expectedQuantity, quantity, reason: 'Inventory history integration case' } });
  const threshold = stock.reserved + 3;
  const alerts = () => api('operations/inventory?search=' + sku + '&alertsOnly=true', { token: operations });

  await adjust(stock.onHand, threshold);
  try {
    assert.ok((await alerts()).some(row => row.warehouseId === stock.warehouseId && row.alertOpenedAt));
    const history = '/inventory/' + stock.warehouseId + '/' + sku + '/history';
    const movements = await api('operations' + history, { token: operations });
    assert.equal(movements[0].type, 'ADJUST');
    assert.equal(movements[0].previousOnHand, stock.onHand);
    assert.equal(movements[0].onHand, threshold);
    assert.deepEqual(await api('warehouse' + history, { token: mumbai }), movements);
    await api('warehouse' + history, { token: delhi, status: 404 });
  } finally {
    await adjust(threshold, stock.onHand);
  }
  assert.ok(!(await alerts()).some(row => row.warehouseId === stock.warehouseId));
});
