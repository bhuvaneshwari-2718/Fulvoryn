const assert = require('node:assert/strict');
const { test } = require('node:test');

test('OpenAPI describes DTOs, public endpoints and bearer requirements for each role', async () => {
  const base = process.env.FULVORYN_URL || 'http://127.0.0.1:8080';
  const response = await fetch(base + '/api/openapi');
  assert.equal(response.status, 200);
  const api = await response.json();
  assert.match(api.openapi, /^3\./);
  assert.equal(api.components.securitySchemes.bearerJwt.scheme, 'bearer');
  assert.equal(api.paths['/api/catalog'].get.security, undefined);
  assert.equal(api.paths['/api/lab/simulate'].post.security, undefined);
  assert.ok(api.paths['/api/shop/checkout'].post.requestBody.content['application/json'].schema);
  for (const [path, method, role] of [
    ['/api/shop/checkout', 'post', 'CUSTOMER'],
    ['/api/warehouse/tasks', 'get', 'WAREHOUSE_MANAGER'],
    ['/api/operations/metrics', 'get', 'OPERATIONS_MANAGER'],
    ['/api/admin/inventory', 'get', 'ADMIN'],
  ]) {
    const operation = api.paths[path][method];
    assert.deepEqual(operation.security, [{ bearerJwt: [] }]);
    assert.match(operation.responses['403'].description, new RegExp(role));
  }
});
