# SoloDev CI/CD & Kubernetes Demo System

A self-contained **Solo-Developer Full-Stack CI/CD & Kubernetes Lab** demonstrating how a single developer can move from code edit to production Kubernetes deployment rapidly—using **real local Git commits & tags**, **automated Node.js tests as a quality gate**, **cached Docker image builds**, **zero-downtime Kubernetes rolling updates**, and **one-click full demo resets**.

Rather than simulating DevOps stages with fake delays, every click inside the Control Plane executes genuine CLI commands (`git`, `npm`, `docker`, `kubectl`) on your machine and streams live output over Server-Sent Events (SSE).

---

## Table of Contents

- [Architecture & Workflow](#architecture--workflow)
- [Tech Stack](#tech-stack)
- [Repository Structure](#repository-structure)
- [Progressive Story Chapters (Releases)](#progressive-story-chapters-releases)
- [How the 4-Stage Pipeline Works](#how-the-4-stage-pipeline-works)
- [Git Graph & Clean Reset Design](#git-graph--clean-reset-design)
- [API Reference](#api-reference)
- [Prerequisites](#prerequisites)
- [Quick Start](#quick-start)
- [Kubernetes Architecture Highlights](#kubernetes-architecture-highlights)
- [Captured Verification Figures (`report_img`)](#captured-verification-figures-report_img)

---

## Architecture & Workflow

```
+-----------------------------------------------------------------------------+
|   Control Plane Web Dashboard (http://localhost:4000)                       |
|   4-Chapter Story UI · Live SSE Console · Live Git Commit Graph · Diff View |
+--------------------------------------+--------------------------------------+
                                       | triggers real local CLIs
                                       v
+-----------------------------------------------------------------------------+
| 1. Version & Commit  -->  git add / commit (conventional name) + git tag    |
| 2. Automated Tests   -->  npm test (node --test)  [QUALITY GATE]            |
|                           +-- FAIL: abort pipeline, keep K8s pods safe!     |
| 3. Container Build   -->  docker build -t solodev-app:<version> ./app       |
| 4. K8s Orchestration -->  update k8s/deployment.yaml -> kubectl apply &     |
|                           rollout status (2 replicas, maxUnavailable: 0)    |
+--------------------------------------+--------------------------------------+
                                       | serves users at localhost:30080
                                       v
+-----------------------------------------------------------------------------+
|   Kubernetes Cluster (LoadBalancer Service -> port 30080 -> targetPort 3000)|
|   +-- Pod Replica 1 (solodev-app)    <-- /api/health readinessProbe         |
|   +-- Pod Replica 2 (solodev-app)    <-- /api/health readinessProbe         |
+-----------------------------------------------------------------------------+
```

---

## Tech Stack

| Layer | Technology Used | Purpose in Demo |
| --- | --- | --- |
| **Control Plane Backend** | Node.js, Express `^4.21.2`, `child_process.spawn`, SSE | Orchestrates real Git, npm, Docker, and Kubernetes commands with fallback ports `[4000, 4100, 4200, 4500, 5050]` |
| **Control Plane UI** | Vanilla HTML5, CSS3, ES6 JavaScript, `EventSource` | 4-Chapter Story Mode, live Git Graph timeline, colorized `git diff HEAD`, Pod cards, load-balancer tester, uptime monitor |
| **Target Application (`./app`)** | Node.js 20+ (Express `^4.21.2`, dark SPA frontend) | Full-stack web app serving REST endpoints, static SPA, and graceful `SIGTERM`/`SIGINT` HTTP connection draining |
| **Automated Testing** | Node.js built-in test runner (`node --test`), `node:assert/strict`, native `fetch()` | Starts ephemeral in-memory Express instances on `127.0.0.1:0` and verifies API status codes, CRUD persistence, filtering, and metrics |
| **Version Control** | Git (`git commit`, `git tag`, `git diff`, `git reset`) | Unified repository at `DevOps_ABA` so commits & tags appear directly in VS Code Source Control Graph and Control Plane Graph |
| **Containerization** | Docker (`node:20-alpine` base image) | Multi-step cached `Dockerfile` copying `package*.json` and running `npm install --omit=dev` before copying app source |
| **Orchestration** | Kubernetes (`Deployment` + `Service`) via Docker Desktop / `kind` | 2-replica zero-downtime `RollingUpdate` (`maxUnavailable: 0`, `maxSurge: 1`) exposed via `LoadBalancer` (`localhost:30080`) |

---

## Repository Structure

```text
DevOps_ABA/
+-- app/                          # Target full-stack Express + SPA application
|   +-- public/index.html         # Browser UI rendered at http://localhost:30080
|   +-- src/
|   |   +-- server.js             # Express server bootstrap + SIGTERM/SIGINT graceful shutdown
|   |   +-- features.js           # Progressive feature routes & in-memory task store
|   +-- test/app.test.js          # Automated integration tests run via `npm test`
|   +-- Dockerfile                # Container recipe using `node:20-alpine`
|   +-- .dockerignore             # Excludes node_modules, .git, test/, and .gitignore from image
|   +-- package.json
+-- control-plane/                # Orchestration server & interactive Story Mode UI
|   +-- public/
|   |   +-- index.html            # 4-chapter dashboard markup
|   |   +-- styles.css            # Dark theme styling & Git Graph node visualization
|   |   +-- app.js                # Frontend state, SSE log consumer, Pod & /api/info pollers
|   +-- src/
|   |   +-- server.js             # Express API + SSE stream (`/api/pipeline/stream`)
|   |   +-- pipeline.js           # 4-stage CI/CD runner, Git Graph & baseline reset logic
|   |   +-- exec.js               # Cross-platform command runner (Windows `npm.cmd` safe)
|   +-- package.json
+-- k8s/                          # Kubernetes manifests applied cleanly per deployment
|   +-- deployment.yaml           # 2-replica Deployment with readiness/liveness HTTP probes
|   +-- service.yaml              # LoadBalancer Service exposing port 30080 -> 3000
+-- releases/                     # Versioned full-stack snapshots loaded into `./app`
|   +-- v1.0.0/                   # Base skeleton + health/info probes
|   +-- v1.1.0/                   # Tasks & Notes CRUD REST API + workspace UI
|   +-- v1.2.0/                   # Live search (`?q`, `?tag`) + `/api/stats` metrics
|   +-- v1.2.1-broken/            # Intentional regression triggering automated test gate
+-- report_img/                   # Evidence screenshots (`Figure_A1` .. `Figure_A5`)
+-- .gitignore
+-- README.md
```

---

## Progressive Story Chapters (Releases)

Each release exists as an inspectable snapshot under `./releases/<version>/` (`src/features.js`, `public/index.html`, `test/app.test.js`, `release.json`). Selecting a step copies its snapshot into `./app/` so you can preview `git diff HEAD` before executing the pipeline:

| Step | Version Tag | Conventional Commit Name | What It Introduces | Expected Pipeline Outcome |
| --- | --- | --- | --- | --- |
| **1** | `v1.0.0` | `chore(v1.0.0): base Express app skeleton, /api/health & /api/info endpoints` | Minimal Express server, `GET /api/health` readiness probe, `GET /api/info` Pod identity endpoint (`Connection: close` so burst requests distribute across Pods), and dark SPA UI. | **Passes** — Deploys `2/2` baseline Pods (`solodev-app:v1.0.0`). |
| **2** | `v1.1.0` | `feat(v1.1.0): add Tasks CRUD REST API (/api/items) & workspace UI` | In-memory task store seeded with initial items, `GET`/`POST`/`PATCH`/`DELETE /api/items` validation (`400` on blank title, `404` on unknown ID), interactive task workspace UI tagging `createdByPod`, and CRUD API tests. | **Passes** — Commits `v1.1.0`, tests pass, rolls out `solodev-app:v1.1.0`. |
| **3** | `v1.2.0` | `feat(v1.2.0): add live search filtering (?q, ?tag) & /api/stats metrics` | Adds `?q` text search and `?tag` category filtering to `GET /api/items`, request counter middleware, `GET /api/stats` (`totalItems`, `completedItems`, `activeItems`, `tagCounts`, `memoryMB`, `uptimeSeconds`, `nodeVersion`), metric cards in the SPA, and zero-downtime rollout verification. | **Passes** — Upgrades Pods incrementally with 0 dropped probes. |
| **4** | `v1.2.1-broken` | `test(v1.2.1-broken): inject persistence & stats regression for CI test gate` | Introduces two realistic bugs in `src/features.js`: `store.create()` returns an item without saving it into `items`, and `store.getStats()` computes `items.length - 99` (`totalItems`) with inverted `activeItems`. | **Blocked at Stage 2** — `npm test` fails; Docker build and `kubectl apply` are skipped so healthy `v1.2.0` Pods keep serving users. |

---

## How the 4-Stage Pipeline Works

1. **Stage 1 — Version & Commit (`git`)**
   - Copies the active chapter's snapshot into `./app` if needed, resolves the pinned baseline reference (`refs/solodev/base`), commits `./app` changes with a descriptive conventional commit message, and creates/moves the matching Git tag (`v1.0.0`, `v1.1.0`, `v1.2.0`, `v1.2.1-broken`).
2. **Stage 2 — Automated Tests (`npm test`)**
   - Runs `node --test test/app.test.js` inside `./app` on an ephemeral server port (`127.0.0.1:0`).
   - If any test assertion fails (as in `v1.2.1-broken`), **Stages 3 and 4 are immediately skipped** and overall pipeline status transitions to `failed` ("Gate Blocked").
3. **Stage 3 — Container Build (`docker build`)**
   - Executes `docker build --progress=plain -t solodev-app:<version> .` inside `./app`.
   - If the active Kubernetes context begins with `kind-`, automatically runs `kind load docker-image solodev-app:<version> --name <cluster>`.
4. **Stage 4 — Kubernetes Orchestration (`kubectl`)**
   - Updates `k8s/deployment.yaml` image tag to `solodev-app:<version>`, executes `kubectl apply -f k8s/`, waits for `kubectl rollout status deployment/solodev-app --timeout=90s`, and verifies 2/2 Pods reach `Ready` on the target image tag.
   - Syncs `k8s/deployment.yaml` cleanly into the newly created unpushed release commit (never amending `origin/main` or the baseline commit) so the IDE Source Control tree stays clean with zero stray modified files.

---

## Git Graph & Clean Reset Design

- **Single Unified Repository (`DevOps_ABA/.git`):** All demo commits are made directly inside the root workspace repository rather than an isolated nested sub-repo, so **every commit and release tag appears immediately in VS Code's Source Control Git Graph** as well as the dashboard's built-in **Git Commit Graph** panel.
- **Scoped Staging:** Stage 1 only commits the demo snapshot paths (`app/src/features.js`, `app/public/index.html`, `app/test/app.test.js`) and Stage 4 folds only `k8s/deployment.yaml` into the unpushed release commit, ensuring unrelated documentation edits are never swept into demo releases.
- **Clean Reset (`↺ Reset Demo to v1.0.0`):**
  1. Removes demo release tags (`v1.1.0`, `v1.2.0`, `v1.2.1-broken`) and restores `v1.0.0`.
  2. Rewinds `main` back to the pinned baseline commit (`refs/solodev/base`) so temporary demo commits disappear cleanly from the Git Graph.
  3. Restores `./app` and `./k8s/deployment.yaml` back to `v1.0.0` (without deleting outside project history).
  4. Rolls Kubernetes back to `2/2` ready Pods serving `solodev-app:v1.0.0`.

---

## API Reference

### Control Plane (`http://localhost:4000`)

| Method & Endpoint | Description |
| --- | --- |
| `GET /api/status` | Returns environment checks (`git`, `docker`, `kubernetes`), Git state + recent commits, release catalog, and pipeline state. |
| `GET /api/pipeline/stream` | Server-Sent Events (SSE) stream pushing `snapshot`, `state`, and real-time `log` events. |
| `POST /api/step/select` | Body `{ "version": "v1.1.0" }` — Loads snapshot files into `./app` so `git diff HEAD` can be previewed before committing. |
| `POST /api/pipeline/run` | Body `{ "version": "v1.1.0" }` — Starts asynchronous 4-stage pipeline execution (`202 Accepted`). |
| `POST /api/demo/reset` | Resets Git history/tags, `./app`, `k8s/deployment.yaml`, and Kubernetes Pods back to `v1.0.0`. |
| `GET /api/k8s/pods` | Queries `kubectl get pods -l app=solodev-app -o json` and formats Pod readiness, image tag, status, IP, and age. |
| `GET /api/app-probe` | Probes `http://127.0.0.1:30080/api/info` (non-pooled connection) to display which Pod responded and on what version. |

### Target App (`http://localhost:30080`)

| Method & Endpoint | Added In | Description |
| --- | --- | --- |
| `GET /api/health` | `v1.0.0` | Returns `200 { "status": "ok" }` for Kubernetes readiness/liveness probes. |
| `GET /api/info` | `v1.0.0` | Returns `appName`, `version`, active Kubernetes `podName`, enabled `features`, and `timestamp` with `Connection: close`. |
| `GET /api/items` | `v1.1.0` | Lists tasks; `v1.2.0+` supports `?q=<search>` and `?tag=<tag>` query filters. |
| `POST /api/items` | `v1.1.0` | Creates a task (`{ "title": "...", "tag": "feature" }`); returns `400` if title is blank. |
| `PATCH /api/items/:id` | `v1.1.0` | Toggles a task's `done` boolean state; returns `404` if not found. |
| `DELETE /api/items/:id` | `v1.1.0` | Deletes a task by ID; returns `404` if not found. |
| `GET /api/stats` | `v1.2.0` | Returns item totals, `tagCounts`, request count, Pod name, RSS `memoryMB`, `uptimeSeconds`, and `nodeVersion`. |

---

## Prerequisites

- **Git** (`2.x+`)
- **Node.js** (`20+`, verified on `v22.19.0`) & **npm**
- **Docker** (with Docker Desktop Kubernetes enabled, or a local `kind` cluster exposing port `30080`)
- **kubectl** CLI configured to target your local cluster (`docker-desktop` or `kind-*`)

---

## Quick Start

1. **Clone the repository and install dependencies:**
   ```bash
   git clone https://github.com/ThE-KuSHaL/devops-demo.git
   cd devops-demo
   cd app && npm install
   cd ../control-plane && npm install
   ```

2. **Ensure Docker Desktop (with Kubernetes enabled) is running:**
   ```bash
   docker info
   kubectl get nodes
   ```

3. **Start the Control Plane server:**
   ```bash
   cd control-plane
   npm start
   ```
   > If port `4000` is reserved on Windows (`EACCES`/`EADDRINUSE`), the server automatically falls back across `4100 -> 4200 -> 4500 -> 5050` and prints the active URL.

4. **Walk through the 4-Chapter Story Dashboard:**
   - Open **http://localhost:4000** (or the logged fallback port).
   - Optionally open the repository folder in VS Code's **Source Control → Graph** panel to watch commits and version tags appear and reset in real time.
   - Step through **Step 1 (`v1.0.0`) -> Step 2 (`v1.1.0`) -> Step 3 (`v1.2.0`) -> Step 4 (`v1.2.1-broken`)**.
   - Open the deployed app directly at **http://localhost:30080** or inside the embedded preview.
   - Click **↺ Reset Demo to v1.0.0** anytime to rewind Git history, tags, `./app`, `k8s/deployment.yaml`, and Kubernetes Pods cleanly back to `v1.0.0`.

5. **Run unit tests manually against `./app`:**
   ```bash
   npm --prefix app test
   ```

---

## Kubernetes Architecture Highlights

- **Zero-Downtime Strategy (`k8s/deployment.yaml`):** `replicas: 2` paired with `RollingUpdate` (`maxUnavailable: 0`, `maxSurge: 1`) guarantees a third Pod boots and passes its `/api/health` readiness probe (`initialDelaySeconds: 2`, `periodSeconds: 3`) *before* any old replica begins terminating.
- **Fast Graceful Drain (`app/src/server.js`):** Explicit `SIGTERM` and `SIGINT` handlers call `server.closeAllConnections?.()` alongside `terminationGracePeriodSeconds: 3`, eliminating 30-second stall delays during rolling updates.
- **Per-Request Load-Balancer Proof (`app/src/features.js`):** `GET /api/info` sets `Connection: close` so repeated browser/dashboard pings open distinct TCP sockets that Kubernetes distributes visibly across both running Pod replicas.
- **Local Image Policy:** `imagePullPolicy: IfNotPresent` ensures Kubernetes runs locally built `solodev-app:<version>` images without attempting to pull from a remote registry.
- **Docker Desktop Port Binding (`k8s/service.yaml`):** `type: LoadBalancer` with `port: 30080`, `targetPort: 3000`, and `nodePort: 30080` binds host port `localhost:30080` reliably on Docker Desktop's `kind`-backed Kubernetes runtime.

---

## Captured Verification Figures (`report_img`)

Pre-captured evidence screenshots from full pipeline execution are stored under `./report_img/`:

| Figure | File | What It Shows |
| --- | --- | --- |
| **Figure A1** | [Figure_A1_Control_Plane_Dashboard_and_Git_Release.png](report_img/Figure_A1_Control_Plane_Dashboard_and_Git_Release.png) | Control Plane dashboard, live `git diff HEAD`, and `v1.1.0` commit/tag execution. |
| **Figure A2** | [Figure_A2_Automated_Testing_Successful_Release.png](report_img/Figure_A2_Automated_Testing_Successful_Release.png) | Passing `npm test` (`node --test`) execution summary for `v1.2.0`. |
| **Figure A3** | [Figure_A3_Docker_Image_Build_and_Local_Image.png](report_img/Figure_A3_Docker_Image_Build_and_Local_Image.png) | `docker build` layer output and `docker images solodev-app` image inventory. |
| **Figure A4** | [Figure_A4_Kubernetes_Deployment_and_Running_Application.png](report_img/Figure_A4_Kubernetes_Deployment_and_Running_Application.png) | `kubectl get pods` running `2/2` replicas alongside the live `v1.2.0` UI on `localhost:30080`. |
| **Figure A5** | [Figure_A5_Failed_Release_Blocked_by_Test_Quality_Gate.png](report_img/Figure_A5_Failed_Release_Blocked_by_Test_Quality_Gate.png) | Failing `v1.2.1-broken` regression blocked at Stage 2 while `v1.2.0` Pods stay protected. |
