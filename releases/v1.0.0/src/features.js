const os = require('os');

const APP_NAME = 'SoloDev K8s App';
const VERSION = '1.0.0';
const FEATURES = ['health-probe', 'pod-identity', 'load-balancer-probe'];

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
  app.get('/api/health', (req, res) => {
    res.status(200).json({ status: 'ok' });
  });

  app.get('/api/info', (req, res) => {
    // Force fresh TCP socket per info probe so K8s NodePort distributes across replicas
    res.set('Connection', 'close');
    res.status(200).json(getAppInfo());
  });
}

module.exports = {
  APP_NAME,
  VERSION,
  FEATURES,
  getAppInfo,
  registerFeatureRoutes,
};
