const os = require('os');
const crypto = require('crypto');

const APP_NAME = 'SoloDev K8s App';
const VERSION = '1.1.0';
const FEATURES = [
  'health-probe',
  'pod-identity',
  'load-balancer-probe',
  'tasks-crud-api',
  'tasks-ui',
];

function createStore() {
  const items = [
    {
      id: 'seed-1',
      title: 'Verify Kubernetes readiness probe on /api/health',
      tag: 'infra',
      done: true,
      createdByPod: os.hostname(),
      createdAt: new Date().toISOString(),
    },
    {
      id: 'seed-2',
      title: 'Test zero-downtime rolling update across 2 replicas',
      tag: 'ops',
      done: false,
      createdByPod: os.hostname(),
      createdAt: new Date().toISOString(),
    },
  ];

  return {
    list() {
      return items.slice();
    },
    create({ title, tag = 'feature' }) {
      const cleanTitle = typeof title === 'string' ? title.trim() : '';
      if (!cleanTitle) {
        return { error: 'Title is required' };
      }
      const item = {
        id: crypto.randomUUID().slice(0, 8),
        title: cleanTitle,
        tag: typeof tag === 'string' && tag.trim() ? tag.trim() : 'feature',
        done: false,
        createdByPod: os.hostname(),
        createdAt: new Date().toISOString(),
      };
      items.unshift(item);
      return { item };
    },
    toggle(id) {
      const target = items.find((item) => item.id === id);
      if (!target) return null;
      target.done = !target.done;
      return target;
    },
    remove(id) {
      const idx = items.findIndex((item) => item.id === id);
      if (idx === -1) return false;
      items.splice(idx, 1);
      return true;
    },
  };
}

function getAppInfo() {
  return {
    appName: APP_NAME,
    version: VERSION,
    podName: os.hostname(),
    features: FEATURES,
    timestamp: new Date().toISOString(),
  };
}

function registerFeatureRoutes(app) {
  const store = createStore();

  app.get('/api/health', (req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  app.get('/api/info', (req, res) => {
    res.set('Connection', 'close');
    res.status(200).json(getAppInfo());
  });

  app.get('/api/items', (req, res) => {
    res.status(200).json({ items: store.list() });
  });

  app.post('/api/items', (req, res) => {
    const result = store.create(req.body || {});
    if (result.error) {
      return res.status(400).json({ error: result.error });
    }
    res.status(201).json({ item: result.item });
  });

  app.patch('/api/items/:id', (req, res) => {
    const updated = store.toggle(req.params.id);
    if (!updated) {
      return res.status(404).json({ error: 'Item not found' });
    }
    res.status(200).json({ item: updated });
  });

  app.delete('/api/items/:id', (req, res) => {
    const deleted = store.remove(req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: 'Item not found' });
    }
    res.status(200).json({ deleted: req.params.id });
  });
}

module.exports = {
  APP_NAME,
  VERSION,
  FEATURES,
  getAppInfo,
  registerFeatureRoutes,
};
