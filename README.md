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
   ```bash
   cd mcp_server
   python -m venv .venv
   .venv/Scripts/python -m pip install -e ".[dev]"
   cp .env.example .env   # set AGENTMEMORY_API_TOKEN from POST /api/v1/auth/login
   ```
   Then point your IDE's MCP config (`~/.gemini/config/mcp_config.json` for Antigravity) at `mcp_server/run_server.py` (see [`mcp_server/mcp_config.example.json`](./mcp_server/mcp_config.example.json)). Full setup, token refresh, and usage instructions are in [`docs/ide-mcp-integration.md`](./docs/ide-mcp-integration.md) and [`AGENTS.md`](./AGENTS.md).

## Project Status (Milestones 1–4 Complete)

- **Milestone 1:** Repository audit, schema design, SQLAlchemy models, Alembic baseline migration (11 tests passing).
- **Milestone 2:** FastAPI foundation, JWT auth (`bcrypt`), access control, users/projects/agents routes, health checks (13 tests passing).
- **Milestone 3:** Core Memory Engine — ingestion, scoring, embeddings, duplicate/conflict detection, lifecycle, adaptive retrieval & observability APIs (37 tests passing).
- **Milestone 4:** Seeded scenario through the real engine, React frontend wired to live APIs, end-to-end scenario & contract tests (3 tests passing; 64 total).

For full details, see [docs/README.md](./docs/README.md), [docs/handover.md](./docs/handover.md), and [docs/implementation_status.md](./docs/implementation_status.md).
