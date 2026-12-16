# AgentMemory

**Persistent, adaptive memory infrastructure for AI agents** — with the **Memory Observatory** web dashboard for inspecting ingestion, lifecycle governance, retrieval traces, and adaptive ranking.

> *"The agent proposes. AgentMemory governs the memory lifecycle."*

## Overview

Unlike a plain vector store that blindly inserts and returns embeddings, AgentMemory governs what is persisted, how memories evolve, and how they are ranked:

- **Ingestion & Governance Pipeline:** Validates candidate memories (including secret detection), classifies type, computes importance and confidence, generates embeddings (`BAAI/bge-small-en-v1.5`, 384d), detects duplicates/conflicts, and records an explicit decision (`stored`, `merged`, `rejected`, `superseded`, or `held_for_review`).
- **Lifecycle Management:** Tracks memories through `Candidate → Validated → Active → Updated → Superseded / Consolidated / Decayed / Deleted` with full version history and conflict resolution.
- **Access-Controlled Hybrid Retrieval:** Combines `pgvector` HNSW similarity search with SQL access-control predicates (personal vs. shared project scope) and 5-factor adaptive ranking:
  $$\text{FinalScore} = w_1 \cdot \text{Similarity} + w_2 \cdot \text{Importance} + w_3 \cdot \text{Recency} + w_4 \cdot \text{Confidence} + w_5 \cdot \text{AccessFrequency}$$
- **Observability:** Appends retrieval traces and lifecycle events to MongoDB for full explainability in the Memory Observatory UI.

## Architecture

- **Backend (`backend/`):** Python 3.13, FastAPI (`/api/v1`), SQLAlchemy 2.0, Alembic, `sentence-transformers` (`BAAI/bge-small-en-v1.5`).
- **Databases:** PostgreSQL 16 + `pgvector` (authoritative records, permissions, vectors) and MongoDB (append-only `retrieval_traces` and `memory_events`).
- **Frontend (`frontend/`):** React 19, TypeScript, Vite 6, Tailwind CSS, React Router 6, Recharts, Axios.

See [docs/architecture.md](./docs/architecture.md) for layer boundaries and request flows.

## Quick Start

1. **Start PostgreSQL (pgvector) & MongoDB** — see [docs/setup_and_installation.md](./docs/setup_and_installation.md).
   - **MongoDB (Windows service, `Manual` / on-demand):** Start with `net start MongoDB` and stop with `net stop MongoDB` in an Administrator terminal.
2. **Backend:**
   ```bash
   cd backend
   py -3.13 -m venv .venv
   .venv/Scripts/python -m pip install --no-compile torch==2.6.0 --index-url https://download.pytorch.org/whl/cpu
   .venv/Scripts/python -m pip install --no-compile -r requirements.txt
   cp .env.example .env
   .venv/Scripts/alembic upgrade head
   .venv/Scripts/python -m app.seed.run --reset
   .venv/Scripts/python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
   ```
3. **Frontend:**
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
   Open `http://localhost:5173`.
4. **MCP Server (IDE Agent Integration — Antigravity / Cursor / VS Code):**

   You can connect your IDE to either a **local STDIO MCP server** or the **cloud Streamable HTTP MCP server** deployed on AWS EC2.

   ### Option A: Local MCP Server (STDIO)

   ```bash
   cd mcp_server
   python -m venv .venv
   .venv/Scripts/python -m pip install -e ".[dev]"
   cp .env.example .env   # set AGENTMEMORY_API_TOKEN from POST /api/v1/auth/login
   ```

   Add a local entry to your IDE's MCP config (`~/.gemini/config/mcp_config.json` for Antigravity; see [`mcp_server/mcp_config.example.json`](./mcp_server/mcp_config.example.json)):

   ```json
   {
     "mcpServers": {
       "agentmemory-local": {
         "command": "D:/Projects/Agent Memory/mcp_server/.venv/Scripts/python.exe",
         "args": [
           "D:/Projects/Agent Memory/mcp_server/run_server.py"
         ],
         "env": {
           "AGENTMEMORY_API_URL": "http://127.0.0.1:8000",
           "AGENTMEMORY_API_TOKEN": "YOUR_LOCAL_JWT_OR_PAT_TOKEN",
           "AGENTMEMORY_DEFAULT_PROJECT": "AgentMemory Platform Development",
           "AGENTMEMORY_LOG_LEVEL": "INFO"
         }
       }
     }
   }
   ```

   ### Option B: Cloud MCP Server on AWS EC2 (Streamable HTTP)

   1. Open your deployed Memory Observatory UI (`https://<EC2_PUBLIC_IP>.sslip.io` or your custom domain) and sign in.
   2. Go to **Settings → MCP integration → Personal Access Tokens**, generate a token, and copy the `am_pat_...` value.
   3. Add the remote `serverUrl` and `Authorization` header to `~/.gemini/config/mcp_config.json` (you can keep both `"agentmemory-local"` and `"agentmemory"` side by side):

   ```json
   {
     "mcpServers": {
       "agentmemory": {
         "serverUrl": "https://<EC2_PUBLIC_IP>.sslip.io/mcp",
         "headers": {
           "Authorization": "Bearer am_pat_YOUR_COPIED_TOKEN"
         }
       }
     }
   }
   ```

   > **Note:** Replace `<EC2_PUBLIC_IP>.sslip.io` with your EC2 `DOMAIN` from `.env` (or your custom domain). Full local setup is in [`docs/ide-mcp-integration.md`](./docs/ide-mcp-integration.md), cloud setup is in [`docs/AWS_EC2_DEPLOYMENT_GUIDE.md`](./docs/AWS_EC2_DEPLOYMENT_GUIDE.md), and agent usage rules are in [`AGENTS.md`](./AGENTS.md).

   ### Option C: Permanent Free URL on AWS EC2 via DuckDNS (Recommended)

   If you stop and start your EC2 instance without an Elastic IP, AWS assigns a new Public IPv4 on each start. Using [DuckDNS](https://www.duckdns.org) with the included boot-sync service keeps your Web UI and MCP endpoint permanent:

   1. **Claim a free subdomain** at `https://www.duckdns.org` (e.g. `agentmemory-hub.duckdns.org`) and copy your **DuckDNS token**.
   2. **Configure `/opt/agentmemory/.env` on EC2**:
      ```env
      DOMAIN=agentmemory-hub.duckdns.org
      DUCKDNS_SUBDOMAIN=agentmemory-hub
      DUCKDNS_TOKEN=<YOUR_DUCKDNS_TOKEN>
      AUTO_SYNC_SSLIP=true
      CORS_ORIGINS=https://agentmemory-hub.duckdns.org
      MCP_PUBLIC_URL=https://agentmemory-hub.duckdns.org/mcp
      AGENTMEMORY_MCP_ALLOWED_HOSTS=localhost:*,127.0.0.1:*,mcp_server:*,agentmemory-hub.duckdns.org,*.duckdns.org,*.sslip.io
      ```
   3. **Enable the boot-sync service on EC2** (runs [`scripts/ec2-sync-ip.sh`](./scripts/ec2-sync-ip.sh) via `systemd` on every start/reboot to update DuckDNS and run `docker compose up -d`):
      ```bash
      cd /opt/agentmemory
      sudo bash scripts/install-ec2-boot-sync.sh
      sudo systemctl start agentmemory-sync-ip.service
      ```
   4. **Configure `~/.gemini/config/mcp_config.json`** once (the URL will no longer change across EC2 restarts):
      ```json
      {
        "mcpServers": {
          "agentmemory": {
            "serverUrl": "https://agentmemory-hub.duckdns.org/mcp",
            "headers": {
              "Authorization": "Bearer am_pat_YOUR_COPIED_TOKEN"
            }
          }
        }
      }
      ```

## Developer Onboarding & Team Workflow

The remote MCP server uses **Per-User Token Pass-Through**: it forwards each developer's `Authorization: Bearer am_pat_...` header directly to the FastAPI backend so every user's sessions, personal memories, and project permissions stay strictly isolated.

### 1. Register & Generate Your Auth Token (`am_pat_...`)
1. Open the deployed Web UI (e.g. `https://agentmemory-hub.duckdns.org`) and **Register** an account (or sign in).
2. Go to **Settings → MCP integration → Personal Access Tokens**.
3. Enter a device label (e.g. `Antigravity Laptop`) and click **Generate token**.
4. Copy the `am_pat_...` token immediately (shown once; valid for 90 days by default; revocable anytime from the same list).
5. Paste it into `~/.gemini/config/mcp_config.json` with the **`Bearer `** prefix:
   ```json
   "Authorization": "Bearer am_pat_YOUR_COPIED_TOKEN"
   ```
   Then click **Refresh** in Antigravity's **MCP Servers** panel.

### 2. Create a Project & Invite Teammates
1. In the Web UI, go to **Projects → New Project** and create a project (e.g. `My App`).
2. To share memories with teammates on the same codebase:
   - Each teammate registers their own account on the Web UI and generates **their own** `am_pat_...` token.
   - The project owner opens the project in **Projects** and adds teammates by email as **Member** (read + write shared memories), **Maintainer** (also manage/edit/delete), or **Viewer** (read-only).
   - Non-members cannot see or query the project (`not found`).

### 3. Connect Any Repository (`AGENTS.md`)
To let your IDE agent automatically read and store knowledge for a specific project, add an `AGENTS.md` file in that repository's root (see [`AGENTS.md`](./AGENTS.md) in this repo as a template) instructing the agent to:
- Always pass `project_id="<Exact Project Name>"` (or its UUID) to `get_relevant_context`, `search_memories`, and `propose_memory`.
- Call `get_relevant_context` / `search_memories` before implementing or debugging features.
- Call `propose_memory` after meaningful decisions, configs, or bug fixes (the backend automatically deduplicates, resolves supersession, and rejects secrets).

## Project Status (Milestones 1–4 Complete)

- **Milestone 1:** Repository audit, schema design, SQLAlchemy models, Alembic baseline migration (11 tests passing).
- **Milestone 2:** FastAPI foundation, JWT auth (`bcrypt`), access control, users/projects/agents routes, health checks (13 tests passing).
- **Milestone 3:** Core Memory Engine — ingestion, scoring, embeddings, duplicate/conflict detection, lifecycle, adaptive retrieval & observability APIs (37 tests passing).
- **Milestone 4:** Seeded scenario through the real engine, React frontend wired to live APIs, end-to-end scenario & contract tests (3 tests passing; 64 total).

For full details, see [docs/README.md](./docs/README.md), [docs/handover.md](./docs/handover.md), and [docs/implementation_status.md](./docs/implementation_status.md).
