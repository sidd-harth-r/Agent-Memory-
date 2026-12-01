# AgentMemory — IDE MCP Integration Guide

This guide explains how to run, configure, and use the **AgentMemory MCP Server** (`mcp_server/`) to connect AI IDE coding agents (starting with **Google Antigravity**) to the existing **AgentMemory FastAPI backend** via the Model Context Protocol (MCP).

---

## 1. Architecture

```text
IDE AI Agent (Antigravity / Cursor / VS Code)
        │
        │  MCP Protocol (stdio)
        ▼
AgentMemory MCP Server  (mcp_server/agentmemory_mcp/)
        │
        │  Authenticated REST (/api/v1/*)
        ▼
Existing FastAPI Backend  (backend/app/)
        │
        ├──► Memory Engine (validation, classification, scoring, dedupe, conflict, ranking)
        └──► PostgreSQL + pgvector (records & embeddings) + MongoDB (traces & events)
```

- **Thin adapter:** All memory intelligence (embeddings, HNSW vector search, 5-factor adaptive ranking, secret rejection, deduplication, conflict detection, and access control) stays in the FastAPI backend.
- **Isolated Python environment:** `mcp_server/.venv` uses `mcp>=1.9.0` (MCP Python SDK 2.x) separately from `backend/.venv` (`fastapi==0.115.6`).

---

## 2. MCP Tool to Backend Service Mapping

| MCP Tool | Backend Endpoint(s) | Backend Engine Service | Purpose |
|---|---|---|---|
| `get_relevant_context` | `POST /api/v1/memories/search`, `GET /api/v1/memories/{id}`, `GET /api/v1/projects` | `engine.retrieval.search()` | Retrieve hydrated, adaptive-ranked project memories before coding tasks. |
| `search_memories` | `POST /api/v1/memories/search`, `GET /api/v1/memories/{id}`, `GET /api/v1/projects` | `engine.retrieval.search()` | Targeted search with optional `memory_type` filter (`architecture`, `decision`, `procedure`, `research`, `bug_fix`, `preference`). |
| `propose_memory` | `POST /api/v1/memories`, `GET /api/v1/projects` | `engine.ingestion.ingest()` | Submit durable facts/decisions through validation, secret checks, dedupe, conflict resolution, and storage. |

---

## 3. Prerequisites & Local Startup

### Step 1: Ensure Databases Are Running
- **PostgreSQL 16 + pgvector** on `localhost:5433` (see `backend/.env`)
- **MongoDB** on `localhost:27017` (on Windows: `net start MongoDB` in an elevated terminal)

### Step 2: Start the AgentMemory FastAPI Backend
```powershell
cd "d:\Projects\Agent Memory\backend"
# First time only (if DB is empty):
# .venv\Scripts\alembic.exe upgrade head
# .venv\Scripts\python.exe -m app.seed.run --reset

.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Verify health: `GET http://127.0.0.1:8000/api/v1/system/health`.

### Step 3: Set Up the MCP Server Environment
```powershell
cd "d:\Projects\Agent Memory\mcp_server"
python -m venv .venv
.venv\Scripts\python.exe -m pip install -e ".[dev]"
copy .env.example .env
```

Obtain a JWT access token from `POST http://127.0.0.1:8000/api/v1/auth/login` (or `/auth/register`) and place it in `mcp_server/.env` (never commit `.env`):

```dotenv
AGENTMEMORY_API_URL=http://127.0.0.1:8000
AGENTMEMORY_API_TOKEN=<your-jwt-access-token>
AGENTMEMORY_DEFAULT_PROJECT=AgentMemory Platform Development
AGENTMEMORY_TIMEOUT=20
AGENTMEMORY_LOG_LEVEL=INFO
```

*(Optional)* Set `AGENTMEMORY_AGENT_ID=<agent-uuid>` if you registered a dedicated MCP agent via `POST /api/v1/agents` and want all retrievals/proposals attributed to that agent.

### Token Expiration & Refresh
JWT access tokens expire after **12 hours** (`jwt_expires_minutes: 720` in `backend/app/config.py`). Restarting the FastAPI backend does **not** refresh the token; once expired, backend calls return `401 Unauthorized`.

To refresh `AGENTMEMORY_API_TOKEN` in `mcp_server/.env` (with the backend running):

```powershell
$res = Invoke-RestMethod -Uri "http://127.0.0.1:8000/api/v1/auth/login" -Method POST -ContentType "application/json" -Body '{"email":"ananya@agentmemory.dev","password":"agentmemory-demo"}'
(Get-Content "d:\Projects\Agent Memory\mcp_server\.env") -replace '^AGENTMEMORY_API_TOKEN=.*', "AGENTMEMORY_API_TOKEN=$($res.accessToken)" | Set-Content "d:\Projects\Agent Memory\mcp_server\.env"
```

Then reload the MCP server in Antigravity (**MCP Servers → Refresh**, or `agy mcp disable agentmemory` followed by `agy mcp enable agentmemory`) so the restarted process reads the new token. *(For longer local dev sessions, you can also set `JWT_EXPIRES_MINUTES=43200` in `backend/.env` before generating a token.)*

---

## 4. IDE Configuration

### Google Antigravity (Recommended First Target)
Antigravity reads global MCP configuration from `~/.gemini/config/mcp_config.json` (on Windows: `C:\Users\<user>\.gemini\config\mcp_config.json`) using the **stdio** transport:

```json
{
  "mcpServers": {
    "agentmemory": {
      "command": "D:/Projects/Agent Memory/mcp_server/.venv/Scripts/python.exe",
      "args": [
        "D:/Projects/Agent Memory/mcp_server/run_server.py"
      ],
      "env": {
        "AGENTMEMORY_API_URL": "http://127.0.0.1:8000",
        "AGENTMEMORY_DEFAULT_PROJECT": "AgentMemory Platform Development",
        "AGENTMEMORY_LOG_LEVEL": "INFO"
      }
    }
  }
}
```

> **Security note:** Keep `AGENTMEMORY_API_TOKEN` in `mcp_server/.env` (gitignored) or in your local machine `~/.gemini/config/mcp_config.json` `env` block. Never commit tokens to `mcp_config.example.json` or repository files.

In Antigravity UI:
1. Open the Agent side panel menu (`...`) → **MCP Servers** → **Manage MCP Servers**.
2. Refresh / reload MCP servers and confirm `agentmemory` is connected and exposes:
   - `get_relevant_context`
   - `search_memories`
   - `propose_memory`

### Cursor (Secondary Compatible Client)
Place in `~/.cursor/mcp.json` or `.cursor/mcp.json` (without committing tokens):
```json
{
  "mcpServers": {
    "agentmemory": {
      "command": "D:/Projects/Agent Memory/mcp_server/.venv/Scripts/python.exe",
      "args": ["D:/Projects/Agent Memory/mcp_server/run_server.py"],
      "env": {
        "AGENTMEMORY_API_URL": "http://127.0.0.1:8000",
        "AGENTMEMORY_API_TOKEN": "${env:AGENTMEMORY_API_TOKEN}"
      }
    }
  }
}
```

### VS Code (Copilot Portable Format)
Place in `~/.copilot/mcp-config.json`:
```json
{
  "mcpServers": {
    "agentmemory": {
      "type": "stdio",
      "command": "D:/Projects/Agent Memory/mcp_server/.venv/Scripts/python.exe",
      "args": ["D:/Projects/Agent Memory/mcp_server/run_server.py"],
      "env": {
        "AGENTMEMORY_API_URL": "http://127.0.0.1:8000",
        "AGENTMEMORY_API_TOKEN": "${env:AGENTMEMORY_API_TOKEN}"
      }
    }
  }
}
```

---

## 5. Agent Policy (`AGENTS.md`)

Workspace-level agent instructions live in [`AGENTS.md`](../AGENTS.md) at the repository root. Antigravity automatically discovers `AGENTS.md` and instructs the LLM to:
1. Call `get_relevant_context` before project-specific implementation or continuation tasks.
2. Call `search_memories` for specific historical facts or decisions.
3. Skip memory calls for unrelated general-knowledge questions.
4. Call `propose_memory` after meaningful work for durable decisions/facts/preferences (using `supersedes` when replacing an older memory).
5. Never store secrets, speculative guesses, or transient errors.

---

## 6. Running Tests

```powershell
# MCP server unit + stdio protocol tests
cd "d:\Projects\Agent Memory\mcp_server"
.venv\Scripts\python.exe -m pytest tests\test_mcp_server.py -v

# Backend regression suite
cd "d:\Projects\Agent Memory\backend"
.venv\Scripts\python.exe -m pytest -v
```
