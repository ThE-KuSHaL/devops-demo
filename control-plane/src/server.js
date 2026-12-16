const path = require('path');
const express = require('express');
const { PipelineController } = require('./pipeline');

const FALLBACK_PORTS = process.env.PORT
  ? [Number(process.env.PORT)]
  : [4000, 4100, 4200, 4500, 5050];
const app = express();
const controller = new PipelineController();

app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

app.get('/api/status', async (req, res) => {
  try {
    const [env, git, releases] = await Promise.all([
      controller.getEnvironmentStatus(),
      controller.getGitState(),
      Promise.resolve(controller.listReleases()),
    ]);
    res.json({
      env,
      git,
      releases,
      pipeline: controller.getSnapshot().state,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/pipeline/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendEvent = (event, data) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  sendEvent('snapshot', controller.getSnapshot());

  const onState = (state) => sendEvent('state', state);
  const onLog = (entry) => sendEvent('log', entry);

  controller.on('state', onState);
  controller.on('log', onLog);

  const heartbeat = setInterval(() => {
    res.write(': keepalive\n\n');
  }, 15000);

  req.on('close', () => {
    clearInterval(heartbeat);
    controller.off('state', onState);
    controller.off('log', onLog);
  });
});

app.post('/api/step/select', async (req, res) => {
  try {
    const { version } = req.body || {};
    const result = await controller.selectRelease(version);
    res.json(result);
  } catch (err) {
    res.status(err.statusCode || 400).json({ error: err.message });
  }
});

app.post('/api/pipeline/run', (req, res) => {
  if (controller.state.running) {
    return res.status(409).json({ error: 'Pipeline run is already in progress' });
  }
  const { version } = req.body || {};
  // Launch asynchronously and stream live progress over SSE
  controller.runPipeline(version).catch(() => {});
  res.status(202).json({ started: true, version: version || controller.state.selectedVersion });
});

app.post('/api/demo/reset', async (req, res) => {
  try {
    const result = await controller.resetDemo();
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(err.statusCode || 500).json({ error: err.message });
  }
});

app.get('/api/k8s/pods', async (req, res) => {
  try {
    const data = await controller.getKubernetesPods();
    res.json(data);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message, pods: [] });
  }
});

app.get('/api/app-probe', async (req, res) => {
  const probe = await controller.probeDeployedApp();
  res.json(probe);
});

function startControlPlane(portIndex = 0) {
  const port = FALLBACK_PORTS[portIndex] ?? 0;
  const server = app.listen(port, () => {
    const addr = server.address();
    const actualPort = typeof addr === 'object' && addr ? addr.port : port;
    console.log(`[solodev-control-plane] running at http://localhost:${actualPort}`);
  });

  server.on('error', (err) => {
    if (
      (err.code === 'EACCES' || err.code === 'EADDRINUSE') &&
      portIndex + 1 < FALLBACK_PORTS.length
    ) {
      console.warn(
        `[solodev-control-plane] Port ${port} unavailable (${err.code}); trying fallback port ${FALLBACK_PORTS[portIndex + 1]}...`
      );
      startControlPlane(portIndex + 1);
      return;
    }
    throw err;
  });
}

startControlPlane();
