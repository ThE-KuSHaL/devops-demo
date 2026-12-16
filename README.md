# SoloDev CI/CD & Kubernetes Demo System

A self-contained **Solo-Developer Full-Stack CI/CD & Kubernetes Lab** demonstrating rapid single-developer iteration with real Git commits/tags, Node.js automated tests (`node --test`), Docker builds (`node:20-alpine`), zero-downtime Kubernetes rolling updates, and an interactive **4-Chapter Story Mode Control Plane**.

## Repository Structure

- `./app` — Full-stack Node.js + Express target app (`GET /api/health`, `GET /api/info`, plus progressive features) and `node --test` integration tests.
- `./releases` — Four real release snapshots (`v1.0.0`, `v1.1.0`, `v1.2.0`, `v1.2.1-broken`) injected into `./app` by the Control Plane.
- `./k8s` — Kubernetes `Deployment` (`replicas: 2`, `maxUnavailable: 0`, `maxSurge: 1`, `readinessProbe`) and `Service` (`nodePort: 30080`).
- `./control-plane` — Dark-themed Story Mode web dashboard with real-time Server-Sent Events (`/api/pipeline/stream`), live `git diff HEAD`, 4-stage pipeline orchestration, live Pod polling, and embedded app preview.

## Prerequisites

- **Git**
- **Node.js** 20+ and **npm**
- **Docker** (with Docker Desktop Kubernetes or a `kind` cluster exposing port `30080`)
- **kubectl**

## Quick Start

1. Install dependencies:
   ```bash
   cd app && npm install
   cd ../control-plane && npm install
   ```
2. Start the Control Plane:
   ```bash
   cd control-plane
   npm start
   ```
3. Open **http://localhost:4000** (or the fallback port logged at startup) to walk through **Step 1 (`v1.0.0`) -> Step 2 (`v1.1.0`) -> Step 3 (`v1.2.0`) -> Step 4 (`v1.2.1-broken`)** and view the live Kubernetes deployment at **http://localhost:30080**.
