const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/server');

describe('SoloDev App v1.0.0 API', () => {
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
    const body = await res.json();
    assert.deepEqual(body, { status: 'ok' });
  });

  it('GET /api/info returns version, podName, features, and timestamp', async () => {
    const res = await fetch(`${baseUrl}/api/info`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.appName, 'SoloDev K8s App');
    assert.equal(body.version, '1.0.0');
    assert.equal(typeof body.podName, 'string');
    assert.ok(body.podName.length > 0);
    assert.ok(Array.isArray(body.features));
    assert.ok(body.features.includes('health-probe'));
    assert.ok(!Number.isNaN(Date.parse(body.timestamp)));
  });
});
