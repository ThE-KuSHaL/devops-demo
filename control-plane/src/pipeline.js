const fs = require('fs');
const path = require('path');
const http = require('http');
const { EventEmitter } = require('events');
const { runCommand, execCapture } = require('./exec');

const ROOT_DIR = path.resolve(__dirname, '..', '..');
const APP_DIR = path.join(ROOT_DIR, 'app');
const RELEASES_DIR = path.join(ROOT_DIR, 'releases');
const K8S_DIR = path.join(ROOT_DIR, 'k8s');
const DEPLOYMENT_YAML = path.join(K8S_DIR, 'deployment.yaml');

const RELEASE_ORDER = ['v1.0.0', 'v1.1.0', 'v1.2.0', 'v1.2.1-broken'];
const SNAPSHOT_FILES = ['src/features.js', 'public/index.html', 'test/app.test.js'];
const SNAPSHOT_REPO_PATHS = SNAPSHOT_FILES.map((relPath) => `app/${relPath}`);
const DEMO_MANAGED_PATHS = [...SNAPSHOT_REPO_PATHS, 'k8s/deployment.yaml'];
const DEMO_ONLY_TAGS = ['v1.1.0', 'v1.2.0', 'v1.2.1-broken'];
const BASELINE_REF = 'refs/solodev/base';
const RELEASE_COMMIT_MESSAGES = {
  'v1.0.0': 'chore(v1.0.0): base Express app skeleton, /api/health & /api/info endpoints',
  'v1.1.0': 'feat(v1.1.0): add Tasks CRUD REST API (/api/items) & workspace UI',
  'v1.2.0': 'feat(v1.2.0): add live search filtering (?q, ?tag) & /api/stats metrics',
  'v1.2.1-broken': 'test(v1.2.1-broken): inject persistence & stats regression for CI test gate',
};
const MAX_LOGS = 400;

function isStackedDemoCommit(subject = '', refs = '') {
  if (DEMO_ONLY_TAGS.some((tag) => refs.includes(`tag: ${tag}`))) {
    return true;
  }
  return /^(feat|test)\(v1\.(1\.0|2\.0|2\.1-broken)\):|^release:\s*v1\.(1\.0|2\.0|2\.1-broken)/.test(
    subject.trim()
  );
}

const STAGE_TEMPLATES = [
  { id: 'commit', name: 'Version & Commit', command: 'git add · commit · tag' },
  { id: 'test', name: 'Automated Tests', command: 'npm test (node --test)' },
  { id: 'build', name: 'Container Build', command: 'docker build + cluster load' },
  { id: 'deploy', name: 'K8s Pod Orchestration', command: 'kubectl apply & rollout' },
];

class PipelineController extends EventEmitter {
  constructor() {
    super();
    this.state = {
      running: false,
      selectedVersion: 'v1.0.0',
      activeVersion: null,
      runId: 0,
      overallStatus: 'idle',
      startedAt: null,
      finishedAt: null,
      stages: this.createFreshStages(),
    };
    this.logs = [];
    this.logSeq = 0;
  }

  createFreshStages() {
    return STAGE_TEMPLATES.map((tpl) => ({
      ...tpl,
      status: 'idle',
      durationMs: null,
      detail: '',
    }));
  }

  appendLog(text, level = 'info', stage = 'system') {
    const entry = {
      id: ++this.logSeq,
      ts: new Date().toISOString(),
      level,
      stage,
      text,
    };
    this.logs.push(entry);
    if (this.logs.length > MAX_LOGS) {
      this.logs.shift();
    }
    this.emit('log', entry);
  }

  emitState() {
    this.emit('state', this.getSnapshot().state);
  }

  getSnapshot() {
    return {
      state: {
        ...this.state,
        stages: this.state.stages.map((s) => ({ ...s })),
      },
      logs: this.logs.slice(-150),
    };
  }

  listReleases() {
    return RELEASE_ORDER.map((version) => {
      const metaPath = path.join(RELEASES_DIR, version, 'release.json');
      const raw = fs.readFileSync(metaPath, 'utf8');
      return JSON.parse(raw);
    });
  }

  async getEnvironmentStatus() {
    const [gitRes, dockerVerRes, dockerInfoRes, ctxRes, nodesRes] = await Promise.all([
      execCapture('git', ['--version']),
      execCapture('docker', ['version', '--format', '{{.Client.Version}}']),
      execCapture('docker', ['info', '--format', '{{.ServerVersion}}']),
      execCapture('kubectl', ['config', 'current-context']),
      execCapture('kubectl', ['get', 'nodes', '--no-headers']),
    ]);

    const kubeContext = ctxRes.code === 0 ? ctxRes.stdout.trim() : 'unavailable';
    const clusterReady = nodesRes.code === 0 && nodesRes.stdout.trim().length > 0;

    return {
      git: {
        ok: gitRes.code === 0,
        version: gitRes.stdout.trim().replace(/^git version\s+/i, '') || 'missing',
      },
      docker: {
        ok: dockerInfoRes.code === 0 && dockerInfoRes.stdout.trim().length > 0,
        clientVersion: dockerVerRes.stdout.trim() || 'missing',
        serverVersion: dockerInfoRes.stdout.trim() || 'daemon stopped',
      },
      kubernetes: {
        ok: clusterReady,
        context: kubeContext,
        isKind: kubeContext.startsWith('kind-'),
        nodesSummary: clusterReady ? nodesRes.stdout.trim().split('\n')[0].trim() : 'unreachable',
      },
    };
  }

  async ensureRepoReady() {
    if (fs.existsSync(path.join(ROOT_DIR, '.git'))) {
      return;
    }
    this.copyReleaseSnapshot('v1.0.0');
    this.updateDeploymentImage('v1.0.0');
    await execCapture('git', ['init', '-b', 'main'], ROOT_DIR);
    await execCapture('git', ['config', 'core.autocrlf', 'false'], ROOT_DIR);
    await execCapture('git', ['add', '-A'], ROOT_DIR);
    await execCapture('git', ['commit', '-m', RELEASE_COMMIT_MESSAGES['v1.0.0']], ROOT_DIR);
    await execCapture('git', ['tag', '-f', 'v1.0.0'], ROOT_DIR);
    const headRes = await execCapture('git', ['rev-parse', 'HEAD'], ROOT_DIR);
    if (headRes.code === 0 && headRes.stdout.trim()) {
      await execCapture('git', ['update-ref', BASELINE_REF, headRes.stdout.trim()], ROOT_DIR);
    }
  }

  async resolveBaselineHash() {
    await this.ensureRepoReady();

    const tagsRes = await execCapture('git', ['tag', '--list', ...DEMO_ONLY_TAGS], ROOT_DIR);
    const hasDemoTags = tagsRes.code === 0 && tagsRes.stdout.trim().length > 0;

    const headInfoRes = await execCapture('git', ['log', '-n', '1', '--format=%H%x09%s%x09%D'], ROOT_DIR);
    const [headHash = '', headSubject = '', headRefs = ''] =
      headInfoRes.code === 0 ? headInfoRes.stdout.trim().split('\t') : [];

    // While no demo releases are stacked above baseline, keep baseline pinned to current HEAD
    if (!hasDemoTags && headHash && !isStackedDemoCommit(headSubject, headRefs)) {
      await execCapture('git', ['update-ref', BASELINE_REF, headHash], ROOT_DIR);
      return headHash;
    }

    const refRes = await execCapture('git', ['rev-parse', '--verify', BASELINE_REF], ROOT_DIR);
    if (refRes.code === 0) {
      const candidate = refRes.stdout.trim();
      const ancRes = await execCapture('git', ['merge-base', '--is-ancestor', candidate, 'HEAD'], ROOT_DIR);
      if (ancRes.code === 0) {
        return candidate;
      }
    }

    const logRes = await execCapture('git', ['log', '-n', '30', '--format=%H%x09%s%x09%D'], ROOT_DIR);
    if (logRes.code === 0) {
      const lines = logRes.stdout.trim().split(/\r?\n/).filter(Boolean);
      for (const line of lines) {
        const [hash, subject = '', refs = ''] = line.split('\t');
        if (!isStackedDemoCommit(subject, refs)) {
          await execCapture('git', ['update-ref', BASELINE_REF, hash], ROOT_DIR);
          return hash;
        }
      }
    }

    const tagRes = await execCapture('git', ['rev-parse', '--verify', 'refs/tags/v1.0.0'], ROOT_DIR);
    if (tagRes.code === 0) {
      return tagRes.stdout.trim();
    }
    return headHash;
  }

  async getGitState() {
    await this.ensureRepoReady();
    const [branchRes, headRes, tagsRes, statusRes, diffRes, logRes] = await Promise.all([
      execCapture('git', ['rev-parse', '--abbrev-ref', 'HEAD'], ROOT_DIR),
      execCapture('git', ['rev-parse', '--short', 'HEAD'], ROOT_DIR),
      execCapture('git', ['tag', '--points-at', 'HEAD'], ROOT_DIR),
      execCapture('git', ['status', '--short', '--', ...DEMO_MANAGED_PATHS], ROOT_DIR),
      execCapture('git', ['diff', 'HEAD', '--', ...DEMO_MANAGED_PATHS], ROOT_DIR),
      execCapture('git', ['log', '-n', '8', '--format=%h%x09%s%x09%D%x09%cr'], ROOT_DIR),
    ]);

    const headCommit = headRes.stdout.trim() || 'none';
    const headTags = tagsRes.code === 0
      ? tagsRes.stdout.trim().split(/\r?\n/).filter(Boolean)
      : [];

    const diffText = diffRes.stdout || '';
    const diffLines = diffText ? diffText.split(/\r?\n/) : [];
    let additions = 0;
    let deletions = 0;
    for (const line of diffLines) {
      if (line.startsWith('+') && !line.startsWith('+++')) additions += 1;
      else if (line.startsWith('-') && !line.startsWith('---')) deletions += 1;
    }

    const changedFiles = statusRes.stdout
      .trim()
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => line.trim());

    const commits = (logRes.stdout || '')
      .trim()
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const [hash = '', subject = '', refsRaw = '', relativeTime = ''] = line.split('\t');
        const refs = refsRaw
          .split(',')
          .map((r) => r.trim())
          .filter(Boolean);
        const tags = refs
          .filter((r) => r.startsWith('tag: '))
          .map((r) => r.replace(/^tag:\s*/, ''));
        const branches = refs.filter((r) => !r.startsWith('tag: '));
        return {
          hash,
          subject,
          tags,
          branches,
          isHead: hash === headCommit,
          relativeTime,
        };
      });

    return {
      branch: branchRes.stdout.trim() || 'main',
      headCommit,
      headTags,
      dirty: changedFiles.length > 0,
      changedFiles,
      diff: diffText,
      stats: { additions, deletions },
      commits,
    };
  }

  copyReleaseSnapshot(version) {
    if (!RELEASE_ORDER.includes(version)) {
      throw new Error(`Unknown release version: ${version}`);
    }
    const releaseDir = path.join(RELEASES_DIR, version);
    for (const relPath of SNAPSHOT_FILES) {
      const src = path.join(releaseDir, relPath);
      const dest = path.join(APP_DIR, relPath);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(src, dest);
    }
  }

  async selectRelease(version) {
    if (this.state.running) {
      const err = new Error('Pipeline run is in progress');
      err.statusCode = 409;
      throw err;
    }
    this.copyReleaseSnapshot(version);
    this.state.selectedVersion = version;
    this.emitState();
    const gitState = await this.getGitState();
    return {
      selectedVersion: version,
      git: gitState,
    };
  }

  updateDeploymentImage(version) {
    const content = fs.readFileSync(DEPLOYMENT_YAML, 'utf8');
    const updated = content.replace(
      /image:\s*solodev-app:[^\r\n]+/,
      `image: solodev-app:${version}`
    );
    fs.writeFileSync(DEPLOYMENT_YAML, updated, 'utf8');
  }

  setStage(index, patch) {
    this.state.stages[index] = {
      ...this.state.stages[index],
      ...patch,
    };
    this.emitState();
  }

  skipRemainingStages(fromIndex, reason) {
    for (let i = fromIndex; i < this.state.stages.length; i += 1) {
      this.setStage(i, {
        status: 'skipped',
        detail: reason,
      });
    }
  }

  async runPipeline(requestedVersion) {
    if (this.state.running) {
      const err = new Error('Pipeline run is already in progress');
      err.statusCode = 409;
      throw err;
    }

    const version = requestedVersion || this.state.selectedVersion || 'v1.0.0';
    if (!RELEASE_ORDER.includes(version)) {
      const err = new Error(`Invalid release version: ${version}`);
      err.statusCode = 400;
      throw err;
    }

    this.state.running = true;
    this.state.selectedVersion = version;
    this.state.activeVersion = version;
    this.state.runId += 1;
    this.state.overallStatus = 'running';
    this.state.startedAt = new Date().toISOString();
    this.state.finishedAt = null;
    this.state.stages = this.createFreshStages();
    this.emitState();

    this.appendLog(`=== Starting Solo CI/CD Pipeline #${this.state.runId} for ${version} ===`, 'highlight', 'system');

    try {
      // Ensure requested snapshot is present in ./app
      this.copyReleaseSnapshot(version);

      // STAGE 1: Version & Commit in unified DevOps_ABA Git repo
      const s1Start = Date.now();
      const baseHash = await this.resolveBaselineHash();
      const commitMessage = RELEASE_COMMIT_MESSAGES[version] || `release(${version}): deploy ${version}`;
      let committedNewRelease = false;

      this.setStage(0, { status: 'running', detail: `Committing & tagging ${version}` });
      this.appendLog(`[Stage 1] Staging ./app snapshot and committing "${commitMessage}"...`, 'stage', 'commit');

      const statusRes = await execCapture(
        'git',
        ['status', '--porcelain', '--', ...SNAPSHOT_REPO_PATHS],
        ROOT_DIR
      );
      if (statusRes.stdout.trim().length > 0) {
        const addRes = await runCommand('git', ['add', '--', ...SNAPSHOT_REPO_PATHS], {
          cwd: ROOT_DIR,
          onLine: (line, stream) => this.appendLog(line, stream === 'stderr' ? 'warn' : 'info', 'commit'),
        });
        if (addRes.code !== 0) {
          throw new Error('git add failed');
        }

        const commitRes = await runCommand(
          'git',
          ['commit', '-m', commitMessage, '--', ...SNAPSHOT_REPO_PATHS],
          {
            cwd: ROOT_DIR,
            onLine: (line, stream) => this.appendLog(line, stream === 'stderr' ? 'warn' : 'info', 'commit'),
          }
        );
        if (commitRes.code !== 0) {
          this.setStage(0, { status: 'failed', durationMs: Date.now() - s1Start, detail: 'git commit failed' });
          this.skipRemainingStages(1, 'Skipped due to Stage 1 failure');
          throw new Error('Stage 1 failed during git commit');
        }
        committedNewRelease = true;
      } else {
        this.appendLog(`Working tree matches HEAD; ensuring tag ${version} points to HEAD.`, 'info', 'commit');
      }

      const tagRes = await runCommand('git', ['tag', '-f', version], {
        cwd: ROOT_DIR,
        onLine: (line, stream) => this.appendLog(line, stream === 'stderr' ? 'warn' : 'info', 'commit'),
      });
      if (tagRes.code !== 0) {
        this.setStage(0, { status: 'failed', durationMs: Date.now() - s1Start, detail: 'git tag failed' });
        this.skipRemainingStages(1, 'Skipped due to Stage 1 failure');
        throw new Error('Stage 1 failed during git tag');
      }

      this.setStage(0, {
        status: 'passed',
        durationMs: Date.now() - s1Start,
        detail: `${commitMessage} [${version}]`,
      });
      this.appendLog(`[Stage 1] Passed — tagged ${version} in Git Graph`, 'success', 'commit');

      // STAGE 2: Automated Tests
      const s2Start = Date.now();
      this.setStage(1, { status: 'running', detail: 'Running npm test (node --test)' });
      this.appendLog('[Stage 2] Running automated unit tests (npm test)...', 'stage', 'test');

      const testRes = await runCommand('npm', ['test'], {
        cwd: APP_DIR,
        onLine: (line, stream) => this.appendLog(line, stream === 'stderr' ? 'error' : 'info', 'test'),
      });
      if (testRes.code !== 0) {
        this.setStage(1, {
          status: 'failed',
          durationMs: Date.now() - s2Start,
          detail: `Exited with code ${testRes.code}`,
        });
        this.skipRemainingStages(2, 'Aborted at test gate');
        this.appendLog(
          `[GATE BLOCKED] Automated tests failed (exit ${testRes.code})! Build & K8s deploy skipped — live Pods protected.`,
          'error',
          'test'
        );
        this.state.overallStatus = 'failed';
        return;
      }

      this.setStage(1, {
        status: 'passed',
        durationMs: Date.now() - s2Start,
        detail: 'All tests passed',
      });
      this.appendLog('[Stage 2] Passed — all automated tests succeeded.', 'success', 'test');

      // STAGE 3: Container Build (+ kind load if kind-* context)
      const s3Start = Date.now();
      const imageTag = `solodev-app:${version}`;
      this.setStage(2, { status: 'running', detail: `Building ${imageTag}` });
      this.appendLog(`[Stage 3] Building Docker image ${imageTag}...`, 'stage', 'build');

      const buildRes = await runCommand('docker', ['build', '--progress=plain', '-t', imageTag, '.'], {
        cwd: APP_DIR,
        onLine: (line) => this.appendLog(line, 'info', 'build'),
      });
      if (buildRes.code !== 0) {
        this.setStage(2, {
          status: 'failed',
          durationMs: Date.now() - s3Start,
          detail: 'docker build failed',
        });
        this.skipRemainingStages(3, 'Skipped due to build failure');
        this.state.overallStatus = 'failed';
        return;
      }

      const ctxRes = await execCapture('kubectl', ['config', 'current-context']);
      const currentContext = ctxRes.code === 0 ? ctxRes.stdout.trim() : '';
      if (currentContext.startsWith('kind-')) {
        const clusterName = currentContext.slice('kind-'.length);
        this.appendLog(
          `[Stage 3] Detected kind cluster "${clusterName}" — loading ${imageTag}...`,
          'stage',
          'build'
        );
        const loadRes = await runCommand(
          'kind',
          ['load', 'docker-image', imageTag, '--name', clusterName],
          {
            cwd: ROOT_DIR,
            onLine: (line, stream) => this.appendLog(line, stream === 'stderr' ? 'warn' : 'info', 'build'),
          }
        );
        if (loadRes.code !== 0) {
          this.setStage(2, {
            status: 'failed',
            durationMs: Date.now() - s3Start,
            detail: 'kind load failed',
          });
          this.skipRemainingStages(3, 'Skipped due to kind load failure');
          this.state.overallStatus = 'failed';
          return;
        }
      } else {
        this.appendLog(
          `[Stage 3] Context "${currentContext || 'unknown'}" uses local Docker image store directly.`,
          'info',
          'build'
        );
      }

      this.setStage(2, {
        status: 'passed',
        durationMs: Date.now() - s3Start,
        detail: imageTag,
      });
      this.appendLog(`[Stage 3] Passed — image ${imageTag} ready.`, 'success', 'build');

      // STAGE 4: K8s Pod Orchestration
      const s4Start = Date.now();
      this.setStage(3, { status: 'running', detail: `Rolling out ${imageTag}` });
      this.appendLog(`[Stage 4] Updating ./k8s/deployment.yaml -> ${imageTag}...`, 'stage', 'deploy');
      this.updateDeploymentImage(version);

      const applyRes = await runCommand('kubectl', ['apply', '-f', K8S_DIR], {
        cwd: ROOT_DIR,
        onLine: (line, stream) => this.appendLog(line, stream === 'stderr' ? 'error' : 'info', 'deploy'),
      });
      if (applyRes.code !== 0) {
        this.setStage(3, {
          status: 'failed',
          durationMs: Date.now() - s4Start,
          detail: 'kubectl apply failed',
        });
        this.state.overallStatus = 'failed';
        return;
      }

      this.appendLog('[Stage 4] Waiting for zero-downtime rolling update (kubectl rollout status)...', 'stage', 'deploy');
      const rolloutRes = await runCommand(
        'kubectl',
        ['rollout', 'status', 'deployment/solodev-app', '--timeout=90s'],
        {
          cwd: ROOT_DIR,
          onLine: (line, stream) => this.appendLog(line, stream === 'stderr' ? 'error' : 'info', 'deploy'),
        }
      );
      if (rolloutRes.code !== 0) {
        this.setStage(3, {
          status: 'failed',
          durationMs: Date.now() - s4Start,
          detail: 'Rollout timed out or failed',
        });
        this.state.overallStatus = 'failed';
        return;
      }

      await this.waitForPodConvergence(version);

      // Keep k8s/deployment.yaml synchronized cleanly in the new release commit (never amend baseHash or origin/main)
      const k8sStatus = await execCapture(
        'git',
        ['status', '--porcelain', '--', 'k8s/deployment.yaml'],
        ROOT_DIR
      );
      if (k8sStatus.stdout.trim().length > 0 && committedNewRelease) {
        const currentHeadRes = await execCapture('git', ['rev-parse', 'HEAD'], ROOT_DIR);
        const currentHead = currentHeadRes.stdout.trim();
        const originCheck = await execCapture('git', ['merge-base', '--is-ancestor', 'HEAD', 'origin/main'], ROOT_DIR);
        const isAlreadyPushed = originCheck.code === 0;
        const stagedOtherRes = await execCapture('git', ['diff', '--cached', '--name-only'], ROOT_DIR);
        const stagedOthers = stagedOtherRes.stdout
          .trim()
          .split(/\r?\n/)
          .filter((f) => f && f !== 'k8s/deployment.yaml');

        if (!isAlreadyPushed && currentHead && currentHead !== baseHash && stagedOthers.length === 0) {
          await execCapture('git', ['add', '--', 'k8s/deployment.yaml'], ROOT_DIR);
          await execCapture('git', ['commit', '--amend', '--no-edit'], ROOT_DIR);
          await execCapture('git', ['tag', '-f', version], ROOT_DIR);
          this.appendLog(`[Stage 4] Included k8s/deployment.yaml (${imageTag}) in commit ${version} (clean working tree).`, 'info', 'deploy');
        }
      }

      this.setStage(3, {
        status: 'passed',
        durationMs: Date.now() - s4Start,
        detail: `2/2 Pods on ${version}`,
      });
      this.state.overallStatus = 'passed';
      this.appendLog(`[Stage 4] Passed — ${imageTag} is live on Kubernetes!`, 'success', 'deploy');
    } catch (err) {
      this.appendLog(`[ERROR] ${err.message}`, 'error', 'system');
      this.state.overallStatus = 'failed';
    } finally {
      this.state.running = false;
      this.state.finishedAt = new Date().toISOString();
      this.emitState();
    }
  }

  async resetDemo() {
    if (this.state.running) {
      const err = new Error('Cannot reset while pipeline is running');
      err.statusCode = 409;
      throw err;
    }

    this.state.running = true;
    this.state.selectedVersion = 'v1.0.0';
    this.state.activeVersion = 'v1.0.0';
    this.state.overallStatus = 'running';
    this.state.stages = this.createFreshStages();
    this.emitState();
    this.appendLog('=== Resetting Demo Environment to v1.0.0 ===', 'highlight', 'system');

    try {
      const baseHash = await this.resolveBaselineHash();
      if (!baseHash) {
        throw new Error('Could not resolve baseline commit for v1.0.0 reset');
      }

      const tagsRes = await execCapture('git', ['tag'], ROOT_DIR);
      const tags = tagsRes.stdout.trim().split(/\r?\n/).filter(Boolean);
      for (const tag of tags) {
        if (DEMO_ONLY_TAGS.includes(tag) || (tag !== 'v1.0.0' && tag.startsWith('v1.'))) {
          await execCapture('git', ['tag', '-d', tag], ROOT_DIR);
        }
      }

      await runCommand('git', ['reset', '--mixed', baseHash], {
        cwd: ROOT_DIR,
        onLine: (line) => this.appendLog(line, 'info', 'system'),
      });
      await runCommand('git', ['checkout', baseHash, '--', ...DEMO_MANAGED_PATHS], {
        cwd: ROOT_DIR,
        onLine: (line) => this.appendLog(line, 'info', 'system'),
      });
      await runCommand('git', ['clean', '-fd', '--', 'app'], {
        cwd: ROOT_DIR,
        onLine: (line) => this.appendLog(line, 'info', 'system'),
      });

      this.copyReleaseSnapshot('v1.0.0');
      this.updateDeploymentImage('v1.0.0');
      await execCapture('git', ['tag', '-f', 'v1.0.0', baseHash], ROOT_DIR);
      await execCapture('git', ['update-ref', BASELINE_REF, baseHash], ROOT_DIR);
      this.appendLog(`[Reset] Git tree & tags restored cleanly to v1.0.0 (${baseHash.slice(0, 7)}).`, 'success', 'system');

      // Ensure solodev-app:v1.0.0 image exists
      const inspectRes = await execCapture('docker', ['image', 'inspect', 'solodev-app:v1.0.0']);
      if (inspectRes.code !== 0) {
        this.appendLog('[Reset] Building missing solodev-app:v1.0.0 image...', 'stage', 'build');
        await runCommand('docker', ['build', '--progress=plain', '-t', 'solodev-app:v1.0.0', '.'], {
          cwd: APP_DIR,
          onLine: (line) => this.appendLog(line, 'info', 'build'),
        });
      }

      const ctxRes = await execCapture('kubectl', ['config', 'current-context']);
      const currentContext = ctxRes.code === 0 ? ctxRes.stdout.trim() : '';
      if (currentContext.startsWith('kind-')) {
        await runCommand(
          'kind',
          ['load', 'docker-image', 'solodev-app:v1.0.0', '--name', currentContext.slice('kind-'.length)],
          { cwd: ROOT_DIR }
        );
      }

      this.updateDeploymentImage('v1.0.0');
      await runCommand('kubectl', ['apply', '-f', K8S_DIR], {
        cwd: ROOT_DIR,
        onLine: (line) => this.appendLog(line, 'info', 'deploy'),
      });
      await runCommand('kubectl', ['rollout', 'status', 'deployment/solodev-app', '--timeout=90s'], {
        cwd: ROOT_DIR,
        onLine: (line, stream) => this.appendLog(line, stream === 'stderr' ? 'error' : 'info', 'deploy'),
      });
      await this.waitForPodConvergence('v1.0.0');

      this.state.overallStatus = 'idle';
      this.appendLog('[Reset] Demo reset complete — Kubernetes running 2/2 Pods at v1.0.0.', 'success', 'system');
      return { git: await this.getGitState() };
    } finally {
      this.state.running = false;
      this.emitState();
    }
  }

  async waitForPodConvergence(expectedTag, timeoutMs = 15000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const res = await this.getKubernetesPods();
      if (
        res.ok &&
        res.pods.length === 2 &&
        res.pods.every((pod) => pod.ready && pod.imageTag === expectedTag)
      ) {
        return;
      }
      await new Promise((r) => setTimeout(r, 500));
    }
  }

  async getKubernetesPods() {
    const res = await execCapture('kubectl', [
      'get',
      'pods',
      '-l',
      'app=solodev-app',
      '-o',
      'json',
    ]);

    if (res.code !== 0) {
      return {
        ok: false,
        error: res.stderr.trim() || 'Unable to query Kubernetes pods',
        pods: [],
      };
    }

    const parsed = JSON.parse(res.stdout || '{"items":[]}');
    const pods = (parsed.items || []).map((pod) => {
      const containerSpec = pod.spec?.containers?.[0] || {};
      const containerStatuses = pod.status?.containerStatuses || [];
      const totalCount = containerStatuses.length || (pod.spec?.containers?.length || 1);
      const readyCount = containerStatuses.filter((c) => c.ready).length;
      const restarts = containerStatuses.reduce((sum, c) => sum + (c.restartCount || 0), 0);

      let displayStatus = pod.status?.phase || 'Unknown';
      if (pod.metadata?.deletionTimestamp) {
        displayStatus = 'Terminating';
      } else {
        const waitingReason = containerStatuses[0]?.state?.waiting?.reason;
        const terminatedReason = containerStatuses[0]?.state?.terminated?.reason;
        if (waitingReason) displayStatus = waitingReason;
        else if (terminatedReason) displayStatus = terminatedReason;
      }

      const image = containerSpec.image || 'unknown';
      const imageTag = image.includes(':') ? image.split(':').pop() : 'latest';
      const createdMs = pod.metadata?.creationTimestamp
        ? Date.parse(pod.metadata.creationTimestamp)
        : Date.now();
      const ageSeconds = Math.max(0, Math.floor((Date.now() - createdMs) / 1000));

      return {
        name: pod.metadata?.name || 'unknown',
        status: displayStatus,
        image,
        imageTag,
        ready: readyCount === totalCount && displayStatus === 'Running',
        readyText: `${readyCount}/${totalCount}`,
        restarts,
        podIP: pod.status?.podIP || '--',
        ageSeconds,
      };
    });

    pods.sort((a, b) => a.ageSeconds - b.ageSeconds);
    return { ok: true, pods };
  }

  probeDeployedApp() {
    return new Promise((resolve) => {
      const req = http.get(
        {
          hostname: '127.0.0.1',
          port: 30080,
          path: '/api/info',
          agent: false,
          timeout: 2200,
          headers: { Connection: 'close', 'Cache-Control': 'no-cache' },
        },
        (res) => {
          let body = '';
          res.on('data', (chunk) => {
            body += chunk;
          });
          res.on('end', () => {
            try {
              const info = JSON.parse(body);
              resolve({ reachable: res.statusCode === 200, statusCode: res.statusCode, info });
            } catch {
              resolve({ reachable: false, error: 'Invalid JSON response from app' });
            }
          });
        }
      );

      req.on('timeout', () => {
        req.destroy();
        resolve({ reachable: false, error: 'Connection timed out' });
      });

      req.on('error', (err) => {
        resolve({ reachable: false, error: err.message });
      });
    });
  }
}

module.exports = {
  PipelineController,
  ROOT_DIR,
  APP_DIR,
  K8S_DIR,
};
