const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');

const base = process.env.FULVORYN_URL || 'http://127.0.0.1:8080';
async function api(path, { status = 200, token, method = 'GET', body } = {}) {
  const response = await fetch(base + '/api/' + path, {
    method,
    headers: { ...(token && { Authorization: 'Bearer ' + token }),
      ...(body !== undefined && { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  assert.equal(response.status, status, path);
  return text ? JSON.parse(text) : null;
}
const refresh = (refreshToken, status = 200) => api('auth/refresh', { method: 'POST', body: { refreshToken }, status });
const register = () => api('auth/register', { method: 'POST', status: 201,
  body: { email: randomUUID() + '@example.test', password: 'IntegrationTest2026!' } });

test('refresh rotates credentials and replay revokes the entire login session', async () => {
  const first = await register();
  const rotated = await refresh(first.refreshToken);
  assert.notEqual(first.refreshToken, rotated.refreshToken);
  await api('shop/profile', { token: rotated.token });
  await refresh(first.refreshToken, 401);
  await api('shop/profile', { token: rotated.token, status: 401 });
  await refresh(rotated.refreshToken, 401);
});

test('logout revokes both access and refresh tokens', async () => {
  const session = await register();
  await api('auth/logout', { token: session.token, method: 'POST', status: 204 });
  await api('shop/profile', { token: session.token, status: 401 });
  await refresh(session.refreshToken, 401);
});
