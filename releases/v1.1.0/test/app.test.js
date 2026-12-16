const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/server');

describe('SoloDev App v1.1.0 API', () => {
  let server;
  let baseUrl;

  before(async () => {
    const app = createApp();
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  });

  it('GET /api/health returns 200 { status: "ok" }', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { status: 'ok' });
  });

  it('GET /api/info returns v1.1.0 metadata and CRUD feature flags', async () => {
    const res = await fetch(`${baseUrl}/api/info`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.version, '1.1.0');
    assert.ok(body.features.includes('tasks-crud-api'));
    assert.ok(body.features.includes('tasks-ui'));
  });

  it('supports GET, POST, PATCH, and DELETE /api/items', async () => {
    const initialRes = await fetch(`${baseUrl}/api/items`);
    assert.equal(initialRes.status, 200);
    const initialData = await initialRes.json();
    assert.ok(Array.isArray(initialData.items));
    const initialCount = initialData.items.length;

    const createRes = await fetch(`${baseUrl}/api/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Run rolling deployment', tag: 'ops' }),
    });
    assert.equal(createRes.status, 201);
    const { item } = await createRes.json();
    assert.equal(item.title, 'Run rolling deployment');
    assert.equal(item.tag, 'ops');
    assert.equal(item.done, false);

    const listRes = await fetch(`${baseUrl}/api/items`);
    const listData = await listRes.json();
    assert.equal(listData.items.length, initialCount + 1);

    const patchRes = await fetch(`${baseUrl}/api/items/${item.id}`, {
      method: 'PATCH',
    });
    assert.equal(patchRes.status, 200);
    const patched = await patchRes.json();
    assert.equal(patched.item.done, true);

    const delRes = await fetch(`${baseUrl}/api/items/${item.id}`, {
      method: 'DELETE',
    });
    assert.equal(delRes.status, 200);
  });

  it('POST /api/items rejects empty titles with 400', async () => {
    const res = await fetch(`${baseUrl}/api/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: '   ' }),
    });
    assert.equal(res.status, 400);
  });
});
