const CHAPTERS = [
  {
    version: 'v1.0.0',
    stepNum: 1,
    tabTitle: 'One Dev, Two Pods',
    tabSub: 'Base App & Load Balancing',
    headline: 'Launch Your Base App Across Two Kubernetes Pods',
    narrative:
      'A solo developer does not wait on PR approvals or manual server setup. You start with a clean Node.js + Express app (v1.0.0) packaged in a lightweight Alpine container and run 2 identical copies (Pods) in Kubernetes behind http://localhost:30080.',
    watchPoints: [
      'Kubernetes runs 2 separate Pods at the same time for high availability.',
      'Clicking "Test Load Balancing" sends multiple requests and shows traffic splitting across both Pods.',
      'Readiness checks (/api/health) tell Kubernetes when each Pod is ready for users.',
    ],
    plainChangeSummary:
      'Base release v1.0.0 includes GET /api/health (for Kubernetes readiness probes), GET /api/info (returning version & Pod hostname), and a dark UI with a Refresh Pod button.',
    loadLabel: 'Load v1.0.0 Base Code',
    runLabel: '▶ Build & Deploy v1.0.0',
    verifyCommands: [
      'cd "C:\\Users\\Kushal H J\\Desktop\\DevOps_ABA"',
      'git status -s',
      'git log --graph --oneline --decorate -n 6',
      'git show --stat v1.0.0',
      'docker images solodev-app',
      'kubectl get pods -l app=solodev-app -o wide',
    ].join('\n'),
  },
  {
    version: 'v1.1.0',
    stepNum: 2,
    tabTitle: 'Ship Feature 1',
    tabSub: 'Tasks CRUD API & UI',
    headline: 'Ship a Full-Stack Task Board Without Team Overhead',
    narrative:
      'Time to add real functionality: a REST API (GET, POST, PATCH, DELETE /api/items) and an interactive Tasks Workspace UI. Load the code to inspect the exact diff, then run the 4-stage Solo CI/CD pipeline to test, containerize, and deploy it.',
    watchPoints: [
      'Step 1 saves and tags your release (v1.1.0) in Git automatically.',
      'Step 2 runs real unit tests (node --test) for creating, toggling, and deleting tasks.',
      'Once deployed, add a task in the live app below—each note displays which Pod handled it!',
    ],
    plainChangeSummary:
      'Adds an in-memory Task & Note store in src/features.js, CRUD API routes (/api/items), an interactive Tasks Workspace form in public/index.html, and API unit tests in test/app.test.js.',
    loadLabel: '1. Inject Feature 1 Code (v1.1.0)',
    runLabel: '▶ Run Solo CI/CD & Deploy v1.1.0',
    verifyCommands: [
      'cd "C:\\Users\\Kushal H J\\Desktop\\DevOps_ABA"',
      'git status -s',
      'git log --graph --oneline --decorate -n 6',
      'git show --stat v1.1.0',
      'git diff v1.0.0..v1.1.0 --stat',
      'docker images solodev-app',
      'kubectl get pods -l app=solodev-app -o wide',
    ].join('\n'),
  },
  {
    version: 'v1.2.0',
    stepNum: 3,
    tabTitle: 'Zero-Downtime Update',
    tabSub: 'Live Search & Metrics',
    headline: 'Upgrade Users to v1.2.0 Without Dropping a Single Request',
    narrative:
      'Users are actively using v1.1.0. Now you are shipping Live Search filtering (?q & ?tag) and System Metrics (/api/stats). Watch how Kubernetes replaces Pods one by one—keeping old Pods serving until new v1.2.0 Pods pass health checks.',
    watchPoints: [
      'Watch the Live Uptime Monitor below during deployment: 0 dropped requests while upgrading!',
      'In the Pods panel, a new v1.2.0 Pod starts (ContainerCreating → Running) BEFORE an old v1.1.0 Pod retires.',
      'Once rolled out, live metric cards and instant search appear in the deployed app below.',
    ],
    plainChangeSummary:
      'Adds real-time query & tag filtering on GET /api/items, a live GET /api/stats endpoint (items, memory MB, uptime, request count), metric cards in UI, and new search/stats tests.',
    loadLabel: '1. Inject Feature 2 Code (v1.2.0)',
    runLabel: '▶ Roll Out v1.2.0 (Zero Downtime)',
    verifyCommands: [
      'cd "C:\\Users\\Kushal H J\\Desktop\\DevOps_ABA"',
      'git status -s',
      'git log --graph --oneline --decorate -n 6',
      'git show --stat v1.2.0',
      'git diff v1.1.0..v1.2.0 --stat',
      'docker images solodev-app',
      'kubectl rollout history deployment/solodev-app',
      'kubectl get pods -l app=solodev-app -o wide',
    ].join('\n'),
  },
  {
    version: 'v1.2.1-broken',
    stepNum: 4,
    tabTitle: 'The Safety Net',
    tabSub: 'Test Gate Stops Bad Code',
    headline: 'Catch a Bug Automatically Before It Reaches Production',
    narrative:
      'Moving fast as a solo developer only works if automated tests act as your safety net. Here we inject an accidental regression bug (v1.2.1-broken) that drops newly saved tasks and miscalculates stats—watch the pipeline catch it and protect live users.',
    watchPoints: [
      'Stage 1 (Git Commit & Tag) succeeds—the bad code is recorded in Git history.',
      'Stage 2 (Automated Tests) FAILS and halts the pipeline immediately.',
      'Stages 3 & 4 (Docker Build & K8s Deploy) are SKIPPED—Kubernetes keeps serving healthy v1.2.0 Pods!',
    ],
    plainChangeSummary:
      'Injects a realistic bug in src/features.js: create() returns an item without saving it to the list, and getStats() computes invalid negative/mismatched item totals.',
    loadLabel: '1. Inject Broken Code (v1.2.1-broken)',
    runLabel: '▶ Run Pipeline (Trigger Test Gate)',
    isGate: true,
    verifyCommands: [
      'cd "C:\\Users\\Kushal H J\\Desktop\\DevOps_ABA"',
      'git status -s',
      'git log --graph --oneline --decorate -n 6',
      'git show --stat v1.2.1-broken',
      'git diff v1.2.0..v1.2.1-broken',
      'npm --prefix app test',
      'kubectl get pods -l app=solodev-app -o wide',
    ].join('\n'),
  },
];

const STAGE_EXPLAIN = {
  commit: 'Stages changes, commits to Git, and tags the release version',
  test: 'Runs npm test (node --test); blocks deploy if any test fails',
  build: 'Builds lightweight node:20-alpine Docker image (cached deps)',
  deploy: 'Updates k8s/deployment.yaml and performs zero-downtime rollout',
};

const state = {
  activeChapterIndex: 0,
  env: null,
  git: null,
  pipeline: null,
  pods: [],
  podsOk: false,
  podsError: '',
  probe: null,
  activeInspectorTab: 'diff',
  previewVisible: true,
  lbHits: {},
  lbRunning: false,
  uptimeMonitor: {
    active: false,
    sent: 0,
    ok: 0,
    dropped: 0,
    versions: [],
  },
  pollingPods: false,
  pollingProbe: false,
  codeLoadedVersion: null,
};

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getActiveChapter() {
  return CHAPTERS[state.activeChapterIndex];
}

function setEnvPill(id, ok, text) {
  const el = document.getElementById(id);
  const dot = el.querySelector('.status-dot');
  const val = el.querySelector('.env-val');
  dot.className = `status-dot ${ok ? 'ok' : 'err'}`;
  val.textContent = text;
}

function renderEnvironment() {
  const env = state.env;
  if (!env) return;
  setEnvPill('env-git', env.git.ok, env.git.version);
  setEnvPill(
    'env-docker',
    env.docker.ok,
    env.docker.ok ? `v${env.docker.serverVersion}` : env.docker.serverVersion
  );
  setEnvPill(
    'env-k8s',
    env.kubernetes.ok,
    env.kubernetes.ok ? env.kubernetes.context : `${env.kubernetes.context} (offline)`
  );
}

function renderStepper() {
  const nav = document.getElementById('story-stepper');
  const liveVersion = state.probe?.reachable && state.probe.info
    ? `v${state.probe.info.version}`
    : null;
  const headTags = state.git?.headTags || [];

  nav.innerHTML = CHAPTERS.map((ch, idx) => {
    const isActive = idx === state.activeChapterIndex;
    const isLive = liveVersion === ch.version;
    const isCommitted = headTags.includes(ch.version);
    let badgeText = ch.version;
    let badgeClass = 'tab-badge';
    if (isLive) {
      badgeText = `${ch.version} · LIVE`;
      badgeClass += ' deployed';
    } else if (isCommitted) {
      badgeText = `${ch.version} · HEAD`;
    }

    return `
      <button
        type="button"
        class="chapter-tab ${isActive ? 'active' : ''} ${ch.isGate ? 'chapter-gate' : ''}"
        data-chapter-index="${idx}"
      >
        <div class="tab-top">
          <span class="tab-step">Step ${ch.stepNum}</span>
          <span class="${badgeClass}">${escapeHtml(badgeText)}</span>
        </div>
        <div class="tab-title">${escapeHtml(ch.tabTitle)}</div>
        <div class="tab-sub">${escapeHtml(ch.tabSub)}</div>
      </button>
    `;
  }).join('');
}

function renderStoryHero() {
  const ch = getActiveChapter();
  const running = Boolean(state.pipeline?.running);
  const headTags = state.git?.headTags || [];
  const headCommit = state.git?.headCommit || '--';
  const headDisplay = headTags.length ? `${headTags.join(', ')} (${headCommit})` : headCommit;

  document.getElementById('chapter-kicker').textContent = `STEP ${ch.stepNum} OF ${CHAPTERS.length}`;
  document.getElementById('chapter-version-pill').textContent = ch.version;
  document.getElementById('git-head-badge').textContent = `Git HEAD: ${headDisplay}`;
  document.getElementById('chapter-title').textContent = ch.headline;
  document.getElementById('chapter-narrative').textContent = ch.narrative;

  document.getElementById('watch-list').innerHTML = ch.watchPoints
    .map((pt) => `<li>${escapeHtml(pt)}</li>`)
    .join('');

  const codeReady =
    state.codeLoadedVersion === ch.version ||
    (!state.git?.dirty && headTags.includes(ch.version));

  const codeTag = document.getElementById('code-ready-tag');
  codeTag.textContent = codeReady ? 'Ready in ./app' : 'Not loaded';
  codeTag.className = `action-status-tag ${codeReady ? 'ready' : ''}`;

  const loadBtn = document.getElementById('load-code-btn');
  loadBtn.disabled = running;
  loadBtn.textContent = codeReady ? `✓ ${ch.loadLabel} (Loaded)` : ch.loadLabel;

  const runBtn = document.getElementById('run-pipeline-btn');
  runBtn.disabled = running;
  runBtn.className = `btn btn-block ${ch.isGate ? 'btn-danger-cta' : 'btn-primary'}`;
  runBtn.textContent = running
    ? `⏳ Running Pipeline (${state.pipeline.activeVersion || ch.version})...`
    : ch.runLabel;

  document.getElementById('prev-chapter-btn').disabled = state.activeChapterIndex === 0;
  document.getElementById('next-chapter-btn').disabled = state.activeChapterIndex === CHAPTERS.length - 1;

  document.getElementById('reset-demo-btn').disabled = running;
}

function formatDuration(ms) {
  if (typeof ms !== 'number') return '--';
  return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`;
}

function renderPipeline() {
  const p = state.pipeline;
  if (!p) return;

  const labelMap = {
    idle: 'Waiting',
    running: `Running ${p.activeVersion || ''}`,
    passed: `Deployed ${p.activeVersion || ''}`,
    failed: `Gate Blocked ${p.activeVersion || ''}`,
  };
  const overallEl = document.getElementById('overall-badge');
  overallEl.textContent = labelMap[p.overallStatus] || p.overallStatus;
  overallEl.className = `overall-badge status-${p.overallStatus}`;

  const statusTextMap = {
    idle: 'waiting',
    running: 'running',
    passed: 'passed',
    failed: 'blocked',
    skipped: 'skipped',
  };

  document.getElementById('stages-list').innerHTML = (p.stages || [])
    .map((stage, idx) => {
      const explain = stage.detail || STAGE_EXPLAIN[stage.id] || stage.command;
      return `
        <div class="stage-card status-${escapeHtml(stage.status)}">
          <div class="stage-info">
            <div class="stage-name">${idx + 1}. ${escapeHtml(stage.name)}</div>
            <div class="stage-explain">${escapeHtml(explain)}</div>
          </div>
          <div class="stage-right">
            <span class="stage-badge status-${escapeHtml(stage.status)}">
              ${escapeHtml(statusTextMap[stage.status] || stage.status)}
            </span>
            <span class="stage-duration">${formatDuration(stage.durationMs)}</span>
          </div>
        </div>
      `;
    })
    .join('');
}

function renderGitGraph() {
  const git = state.git;
  const branchEl = document.getElementById('git-branch-pill');
  const listEl = document.getElementById('git-graph-list');
  if (!branchEl || !listEl || !git) return;

  const branchName = git.branch || 'main';
  branchEl.textContent = `branch: ${branchName} · ${git.commits?.length || 0} commits shown`;

  const commits = git.commits || [];
  if (commits.length === 0) {
    listEl.innerHTML = '<div class="empty-state">No commits found in repository.</div>';
    return;
  }

  listEl.innerHTML = commits
    .map((c) => {
      const tagBadges = (c.tags || [])
        .map((t) => {
          const isBroken = t.includes('broken');
          return `<span class="git-ref-badge tag-badge ${isBroken ? 'tag-broken' : ''}">${escapeHtml(t)}</span>`;
        })
        .join('');
      const branchBadges = (c.branches || [])
        .map((b) => `<span class="git-ref-badge">${escapeHtml(b)}</span>`)
        .join('');

      return `
        <div class="git-node ${c.isHead ? 'is-head' : ''}">
          <div class="git-rail">
            <span class="git-stem git-stem-top"></span>
            <span class="git-dot"></span>
            <span class="git-stem git-stem-bot"></span>
          </div>
          <div class="git-commit-body">
            <div class="git-commit-top">
              <span class="git-hash">${escapeHtml(c.hash)}</span>
              ${tagBadges}
              ${branchBadges}
              <span class="git-time">${escapeHtml(c.relativeTime || '')}</span>
            </div>
            <div class="git-subject" title="${escapeHtml(c.subject)}">${escapeHtml(c.subject)}</div>
          </div>
        </div>
      `;
    })
    .join('');
}

function renderDiff() {
  const ch = getActiveChapter();
  document.getElementById('plain-change-box').innerHTML =
    `<strong>Plain-English Summary (${escapeHtml(ch.version)}):</strong> ${escapeHtml(ch.plainChangeSummary)}`;

  const git = state.git;
  if (!git) return;

  const filesEl = document.getElementById('diff-files');
  filesEl.innerHTML = (git.changedFiles || [])
    .map((f) => `<span class="file-chip">${escapeHtml(f)}</span>`)
    .join('');

  const statsEl = document.getElementById('diff-stats');
  statsEl.textContent = git.dirty
    ? `+${git.stats.additions} / -${git.stats.deletions} lines`
    : 'Working tree matches HEAD';

  const viewer = document.getElementById('diff-viewer');
  if (!git.diff || !git.diff.trim()) {
    const headTags = git.headTags?.length ? git.headTags.join(', ') : git.headCommit;
    viewer.innerHTML = `<span class="diff-hunk"># ./app currently matches committed Git HEAD (${escapeHtml(headTags)}).\n# Click "${escapeHtml(ch.loadLabel)}" above to preview changes for ${escapeHtml(ch.version)}.</span>`;
    return;
  }

  viewer.innerHTML = git.diff
    .split(/\r?\n/)
    .map((line) => {
      let cls = 'diff-line';
      if (line.startsWith('+++') || line.startsWith('---') || line.startsWith('diff --git') || line.startsWith('index ')) {
        cls += ' diff-meta';
      } else if (line.startsWith('@@')) {
        cls += ' diff-hunk';
      } else if (line.startsWith('+')) {
        cls += ' diff-add';
      } else if (line.startsWith('-')) {
        cls += ' diff-del';
      }
      return `<span class="${cls}">${escapeHtml(line)}</span>`;
    })
    .join('\n');
}

function friendlyPodMeaning(pod) {
  if (pod.status === 'Terminating') return 'Draining connections & shutting down';
  if (pod.status === 'ContainerCreating' || pod.status === 'Pending') {
    return 'Starting new container & waiting for /api/health';
  }
  if (pod.ready && pod.status === 'Running') return 'Healthy & serving user traffic';
  return `Pod state: ${pod.status}`;
}

function renderPods() {
  const replicaBadge = document.getElementById('replica-badge');
  const podsEl = document.getElementById('pods-list');

  if (!state.podsOk) {
    replicaBadge.textContent = 'Cluster Offline';
    podsEl.innerHTML = `<div class="empty-state">${escapeHtml(state.podsError || 'Kubernetes unreachable')}</div>`;
    return;
  }

  const pods = state.pods || [];
  const readyPods = pods.filter((p) => p.ready).length;
  replicaBadge.textContent = `${readyPods}/2 Ready`;

  if (pods.length === 0) {
    podsEl.innerHTML = '<div class="empty-state">No Pods deployed yet. Run Step 1 to deploy v1.0.0.</div>';
    return;
  }

  podsEl.innerHTML = pods
    .map((pod) => {
      let cardCls = 'pod-card';
      if (pod.status === 'Terminating') cardCls += ' pod-terminating';
      else if (pod.status === 'ContainerCreating' || pod.status === 'Pending') cardCls += ' pod-creating';
      else if (pod.status === 'Running') cardCls += ' pod-running';

      return `
        <div class="${cardCls}">
          <div class="pod-top">
            <span class="pod-name">${escapeHtml(pod.name)}</span>
            <span class="pod-status-pill pod-status-${escapeHtml(pod.status)}">${escapeHtml(pod.status)}</span>
          </div>
          <div class="pod-friendly">${escapeHtml(friendlyPodMeaning(pod))}</div>
          <div class="pod-meta">
            <span class="img-tag">${escapeHtml(pod.imageTag)}</span>
            <span>Ready: <strong>${escapeHtml(pod.readyText)}</strong></span>
            <span>Age: ${pod.ageSeconds}s</span>
          </div>
        </div>
      `;
    })
    .join('');
}

function renderProbeHeader() {
  const dot = document.getElementById('live-app-dot');
  const verEl = document.getElementById('live-app-version');
  const mini = document.getElementById('probe-mini');

  if (state.probe?.reachable && state.probe.info) {
    dot.className = 'status-dot ok';
    verEl.textContent = `v${state.probe.info.version}`;
    mini.textContent = `LIVE v${state.probe.info.version} · ${state.probe.info.podName}`;
  } else {
    dot.className = 'status-dot err';
    verEl.textContent = 'Offline';
    mini.textContent = 'App unreachable';
  }
}

function renderSpotlight() {
  const ch = getActiveChapter();
  const card = document.getElementById('spotlight-card');
  const liveVer = state.probe?.reachable && state.probe.info ? `v${state.probe.info.version}` : 'Offline';

  if (ch.version === 'v1.0.0') {
    card.className = 'spotlight-card';
    const entries = Object.entries(state.lbHits);
    const totalHits = entries.reduce((s, [, count]) => s + count, 0);
    const barsHtml = entries.length
      ? entries
          .map(([pod, count]) => {
            const pct = totalHits ? Math.round((count / totalHits) * 100) : 0;
            return `
              <div class="lb-row">
                <span>${escapeHtml(pod)}</span>
                <div class="lb-track"><div class="lb-fill" style="width:${pct}%"></div></div>
                <span>${count}x</span>
              </div>
            `;
          })
          .join('')
      : '<div class="spotlight-desc">Click "Test Load Balancing (Ping 6x)" to prove Kubernetes distributes traffic across multiple Pods.</div>';

    card.innerHTML = `
      <div class="spotlight-top">
        <div>
          <div class="spotlight-title">Interactive Proof: Kubernetes Load Balancing</div>
          <div class="spotlight-desc">Currently serving <strong>${escapeHtml(liveVer)}</strong> on localhost:30080</div>
        </div>
        <button id="lb-test-btn" class="btn btn-outline btn-sm" type="button" ${state.lbRunning ? 'disabled' : ''}>
          ${state.lbRunning ? 'Pinging...' : '⚡ Test Load Balancing (Ping 6x)'}
        </button>
      </div>
      <div class="lb-bars">${barsHtml}</div>
    `;

    const lbBtn = document.getElementById('lb-test-btn');
    if (lbBtn) lbBtn.addEventListener('click', runLoadBalancerBurst);
    return;
  }

  if (ch.version === 'v1.1.0') {
    const ready = liveVer === 'v1.1.0';
    card.className = `spotlight-card ${ready ? 'shield-ok' : ''}`;
    card.innerHTML = `
      <div class="spotlight-top">
        <div class="spotlight-title">Interactive Proof: Full-Stack CRUD Feature</div>
        <span class="stage-badge ${ready ? 'status-passed' : 'status-idle'}">
          ${ready ? 'v1.1.0 Live' : `Currently ${escapeHtml(liveVer)}`}
        </span>
      </div>
      <div class="spotlight-desc">
        ${ready
          ? 'v1.1.0 is live! Use the Tasks Workspace in the preview below to create, complete, or delete notes—each saved note tags which Kubernetes Pod processed it.'
          : 'Run Step 2 above to upgrade Kubernetes from v1.0.0 to v1.1.0 and unlock the interactive Tasks Workspace below.'}
      </div>
    `;
    return;
  }

  if (ch.version === 'v1.2.0') {
    const um = state.uptimeMonitor;
    card.className = `spotlight-card ${um.dropped === 0 && um.sent > 0 ? 'shield-ok' : ''}`;
    const vers = um.versions.length ? um.versions.join(' → ') : liveVer;
    card.innerHTML = `
      <div class="spotlight-top">
        <div>
          <div class="spotlight-title">Zero-Downtime Rollout Heartbeat</div>
          <div class="spotlight-desc">Pings localhost:30080/api/info continuously during deployment</div>
        </div>
        <span class="stage-badge ${um.active ? 'status-running' : 'status-passed'}">
          ${um.active ? 'Monitoring Rollout...' : '100% Reachable'}
        </span>
      </div>
      <div class="uptime-grid">
        <div class="uptime-box">
          <div class="uptime-label">Probes Sent</div>
          <div class="uptime-val">${um.sent}</div>
        </div>
        <div class="uptime-box">
          <div class="uptime-label">Dropped</div>
          <div class="uptime-val" style="color:${um.dropped === 0 ? 'var(--green)' : 'var(--red)'}">${um.dropped}</div>
        </div>
        <div class="uptime-box">
          <div class="uptime-label">Version Path</div>
          <div class="uptime-val" style="color:var(--accent)">${escapeHtml(vers)}</div>
        </div>
      </div>
    `;
    return;
  }

  // Step 4: v1.2.1-broken
  const blocked = state.pipeline?.overallStatus === 'failed' && state.pipeline?.activeVersion === 'v1.2.1-broken';
  card.className = `spotlight-card ${blocked ? 'shield-ok' : 'shield-alert'}`;
  card.innerHTML = `
    <div class="spotlight-top">
      <div>
        <div class="spotlight-title">Production Safety Shield</div>
        <div class="spotlight-desc">
          ${blocked
            ? `Blocked! Stage 2 failed and halted the pipeline—production is STILL safely serving <strong>${escapeHtml(liveVer)}</strong>!`
            : `Live cluster is currently serving <strong>${escapeHtml(liveVer)}</strong>. Run the pipeline to prove broken code cannot reach these Pods.`}
        </div>
      </div>
      <span class="stage-badge ${blocked ? 'status-passed' : 'status-idle'}">
        ${blocked ? 'Pods Protected' : 'Ready to Test'}
      </span>
    </div>
    ${blocked ? `
      <div style="display:flex; gap:8px; flex-wrap:wrap;">
        <button id="fix-forward-btn" type="button" class="btn btn-outline btn-sm">↩ Jump to Step 3 (Fix Forward to v1.2.0)</button>
      </div>
    ` : ''}
  `;

  const fixBtn = document.getElementById('fix-forward-btn');
  if (fixBtn) {
    fixBtn.addEventListener('click', () => switchChapter(2));
  }
}

function appendTerminalLog(entry) {
  const container = document.getElementById('terminal-logs');
  const line = document.createElement('div');
  line.className = `log-line log-${entry.level || 'info'}`;
  const timeStr = new Date(entry.ts).toLocaleTimeString([], { hour12: false });
  line.innerHTML = `<span class="log-ts">[${timeStr}]</span>${escapeHtml(entry.text)}`;
  container.appendChild(line);

  while (container.childElementCount > 350) {
    container.removeChild(container.firstElementChild);
  }
  container.scrollTop = container.scrollHeight;
}

function renderCliVerify() {
  const ch = getActiveChapter();
  document.getElementById('cli-verify-title').textContent =
    `Backup: Manual Terminal Commands (Step ${ch.stepNum} · ${ch.version})`;
  document.getElementById('cli-verify-code').textContent = ch.verifyCommands;
}

async function copyCliCommands(e) {
  if (e) {
    e.preventDefault();
    e.stopPropagation();
  }
  const ch = getActiveChapter();
  const text = ch.verifyCommands;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    document.body.appendChild(area);
    area.select();
    document.execCommand('copy');
    document.body.removeChild(area);
  }
  const btn = document.getElementById('copy-cli-btn');
  btn.textContent = '✓ Copied!';
  setTimeout(() => {
    btn.textContent = 'Copy Commands';
  }, 1800);
}

function renderAll() {
  renderEnvironment();
  renderStepper();
  renderStoryHero();
  renderPipeline();
  renderGitGraph();
  renderDiff();
  renderCliVerify();
  renderPods();
  renderProbeHeader();
  renderSpotlight();
}

async function refreshStatus() {
  const res = await fetch('/api/status', { cache: 'no-store' });
  const data = await res.json();
  state.env = data.env;
  state.git = data.git;
  state.pipeline = data.pipeline;
  renderAll();
}

async function pollPods() {
  if (state.pollingPods) return;
  state.pollingPods = true;
  try {
    const res = await fetch('/api/k8s/pods', { cache: 'no-store' });
    const data = await res.json();
    state.podsOk = Boolean(data.ok);
    state.podsError = data.error || '';
    state.pods = data.pods || [];
    renderPods();
  } catch (err) {
    state.podsOk = false;
    state.podsError = err.message;
    renderPods();
  } finally {
    state.pollingPods = false;
  }
}

async function pollAppProbe() {
  if (state.pollingProbe) return;
  state.pollingProbe = true;
  try {
    const res = await fetch('/api/app-probe', { cache: 'no-store' });
    const data = await res.json();
    state.probe = data;

    if (state.uptimeMonitor.active) {
      state.uptimeMonitor.sent += 1;
      if (data.reachable && data.info) {
        state.uptimeMonitor.ok += 1;
        const ver = `v${data.info.version}`;
        if (state.uptimeMonitor.versions[state.uptimeMonitor.versions.length - 1] !== ver) {
          state.uptimeMonitor.versions.push(ver);
        }
      } else {
        state.uptimeMonitor.dropped += 1;
      }
      renderSpotlight();
    }

    renderProbeHeader();
    renderStepper();
  } catch (_) {
    if (state.uptimeMonitor.active) {
      state.uptimeMonitor.sent += 1;
      state.uptimeMonitor.dropped += 1;
      renderSpotlight();
    }
  } finally {
    state.pollingProbe = false;
  }
}

async function runLoadBalancerBurst() {
  if (state.lbRunning) return;
  state.lbRunning = true;
  state.lbHits = {};
  renderSpotlight();
  try {
    for (let i = 0; i < 6; i += 1) {
      const res = await fetch('/api/app-probe', { cache: 'no-store' });
      const data = await res.json();
      if (data.reachable && data.info?.podName) {
        const name = data.info.podName;
        state.lbHits[name] = (state.lbHits[name] || 0) + 1;
        renderSpotlight();
      }
      await new Promise((r) => setTimeout(r, 120));
    }
  } finally {
    state.lbRunning = false;
    renderSpotlight();
  }
}

async function loadChapterCode() {
  const ch = getActiveChapter();
  const res = await fetch('/api/step/select', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ version: ch.version }),
  });
  const data = await res.json();
  if (!res.ok) {
    alert(data.error || 'Could not load chapter code');
    return;
  }
  state.codeLoadedVersion = ch.version;
  state.git = data.git;
  renderStoryHero();
  renderDiff();
  renderStepper();
}

async function runActiveChapterPipeline() {
  const ch = getActiveChapter();
  state.codeLoadedVersion = ch.version;
  if (ch.version === 'v1.2.0') {
    state.uptimeMonitor = { active: true, sent: 0, ok: 0, dropped: 0, versions: [] };
  }
  const res = await fetch('/api/pipeline/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ version: ch.version }),
  });
  if (!res.ok) {
    const data = await res.json();
    alert(data.error || 'Unable to start pipeline');
    state.uptimeMonitor.active = false;
  }
}

async function resetDemo() {
  const btn = document.getElementById('reset-demo-btn');
  btn.disabled = true;
  btn.textContent = '⏳ Resetting...';
  try {
    const res = await fetch('/api/demo/reset', { method: 'POST' });
    const data = await res.json();
    if (!res.ok) {
      alert(data.error || 'Reset failed');
    } else {
      state.activeChapterIndex = 0;
      state.codeLoadedVersion = 'v1.0.0';
      state.lbHits = {};
      state.uptimeMonitor = { active: false, sent: 0, ok: 0, dropped: 0, versions: [] };
      await refreshStatus();
      await pollPods();
      await pollAppProbe();
      reloadPreview();
    }
  } finally {
    btn.disabled = false;
    btn.textContent = '↺ Reset Demo to v1.0.0';
  }
}

function reloadPreview() {
  const frame = document.getElementById('app-preview-frame');
  if (frame && state.previewVisible) {
    frame.src = `http://localhost:30080/?t=${Date.now()}`;
  }
}

function switchChapter(index) {
  if (index < 0 || index >= CHAPTERS.length) return;
  state.activeChapterIndex = index;
  renderStoryHero();
  renderStepper();
  renderDiff();
  renderCliVerify();
  renderSpotlight();
}

function connectSSE() {
  const sseDot = document.getElementById('sse-dot');
  const source = new EventSource('/api/pipeline/stream');

  source.addEventListener('open', () => {
    sseDot.className = 'status-dot ok';
  });

  source.addEventListener('error', () => {
    sseDot.className = 'status-dot err';
  });

  source.addEventListener('snapshot', (e) => {
    const payload = JSON.parse(e.data);
    state.pipeline = payload.state;
    const terminal = document.getElementById('terminal-logs');
    terminal.innerHTML = '';
    const logs = payload.logs || [];
    if (logs.length === 0) {
      appendTerminalLog({
        ts: new Date().toISOString(),
        level: 'stage',
        text: 'Live SSE console connected — real Git, npm test, Docker, and kubectl logs will stream here.',
      });
    } else {
      logs.forEach(appendTerminalLog);
    }
    renderPipeline();
    renderStoryHero();
  });

  source.addEventListener('state', async (e) => {
    const pipelineState = JSON.parse(e.data);
    const prevStage0Status = state.pipeline?.stages?.[0]?.status;
    state.pipeline = pipelineState;
    renderPipeline();
    renderStoryHero();
    renderSpotlight();

    if (prevStage0Status !== 'passed' && pipelineState.stages?.[0]?.status === 'passed') {
      await refreshStatus();
    }

    if (!pipelineState.running) {
      state.uptimeMonitor.active = false;
      await refreshStatus();
      await pollPods();
      await pollAppProbe();
      if (pipelineState.overallStatus === 'passed') {
        reloadPreview();
      }
    }
  });

  source.addEventListener('log', (e) => {
    appendTerminalLog(JSON.parse(e.data));
  });
}

document.getElementById('story-stepper').addEventListener('click', (e) => {
  const tab = e.target.closest('[data-chapter-index]');
  if (!tab) return;
  switchChapter(Number(tab.dataset.chapterIndex));
});

document.getElementById('load-code-btn').addEventListener('click', loadChapterCode);
document.getElementById('run-pipeline-btn').addEventListener('click', runActiveChapterPipeline);
document.getElementById('prev-chapter-btn').addEventListener('click', () =>
  switchChapter(state.activeChapterIndex - 1)
);
document.getElementById('next-chapter-btn').addEventListener('click', () =>
  switchChapter(state.activeChapterIndex + 1)
);
document.getElementById('reset-demo-btn').addEventListener('click', resetDemo);

document.getElementById('clear-logs-btn').addEventListener('click', () => {
  document.getElementById('terminal-logs').innerHTML = '';
});

document.getElementById('copy-cli-btn').addEventListener('click', copyCliCommands);

document.getElementById('reload-preview-btn').addEventListener('click', reloadPreview);

document.getElementById('toggle-preview-btn').addEventListener('click', () => {
  state.previewVisible = !state.previewVisible;
  document.getElementById('preview-frame-wrap').classList.toggle('hidden', !state.previewVisible);
  document.getElementById('toggle-preview-btn').textContent = state.previewVisible ? 'Hide' : 'Show';
  if (state.previewVisible) reloadPreview();
});

(async function init() {
  await refreshStatus();
  await Promise.all([pollPods(), pollAppProbe()]);

  // Automatically focus the chapter matching the currently live version if present
  const liveVer = state.probe?.reachable && state.probe.info ? `v${state.probe.info.version}` : null;
  if (liveVer) {
    const idx = CHAPTERS.findIndex((c) => c.version === liveVer);
    if (idx >= 0) state.activeChapterIndex = idx;
  }
  renderAll();

  connectSSE();
  setInterval(pollPods, 2000);
  setInterval(() => pollAppProbe(), state.uptimeMonitor.active ? 900 : 2000);
  setInterval(() => {
    if (state.uptimeMonitor.active) pollAppProbe();
  }, 900);
})();
