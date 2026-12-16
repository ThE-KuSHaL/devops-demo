const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/server');

describe('SoloDev App v1.2.0 API', () => {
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

  it('GET /api/info returns v1.2.0 metadata and search/metrics feature flags', async () => {
    const res = await fetch(`${baseUrl}/api/info`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.version, '1.2.0');
    assert.ok(body.features.includes('live-search'));
    assert.ok(body.features.includes('system-metrics'));
  });

  it('supports CRUD and live search query filtering on /api/items', async () => {
    const createRes = await fetch(`${baseUrl}/api/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Canary rollout checklist', tag: 'ops' }),
    });
    assert.equal(createRes.status, 201);
    const { item } = await createRes.json();
    assert.equal(item.title, 'Canary rollout checklist');

    const searchRes = await fetch(`${baseUrl}/api/items?q=canary&tag=ops`);
    assert.equal(searchRes.status, 200);
    const searchData = await searchRes.json();
    assert.ok(searchData.items.some((entry) => entry.id === item.id));

    const emptySearchRes = await fetch(`${baseUrl}/api/items?q=zzzz-no-match`);
    const emptyData = await emptySearchRes.json();
    assert.equal(emptyData.items.length, 0);

    const delRes = await fetch(`${baseUrl}/api/items/${item.id}`, {
      method: 'DELETE',
    });
    assert.equal(delRes.status, 200);
  });

  it('GET /api/stats returns accurate item counts and pod system metrics', async () => {
    const itemsRes = await fetch(`${baseUrl}/api/items`);
    const { items } = await itemsRes.json();

    const statsRes = await fetch(`${baseUrl}/api/stats`);
    assert.equal(statsRes.status, 200);
    const stats = await statsRes.json();

    assert.equal(stats.totalItems, items.length);
    assert.equal(stats.activeItems + stats.completedItems, stats.totalItems);
    assert.equal(typeof stats.podName, 'string');
    assert.ok(stats.memoryMB > 0);
    assert.ok(stats.requestCount >= 2);
  });
});
