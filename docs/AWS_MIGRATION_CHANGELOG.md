# AgentMemory — AWS EC2 Migration Changelog

This document records all codebase, infrastructure, authentication, and configuration changes made to migrate **AgentMemory** to AWS EC2 using Docker Compose, Caddy HTTPS, and Streamable HTTP MCP.

---

## 1. MCP Client Changes

- **Local STDIO (Preserved)**: Continues to use `"command"` + `"args": ["run_server.py"]` with `AGENTMEMORY_API_TOKEN` in `mcp_server/.env` or IDE `env`.
- **Remote Streamable HTTP (New)**: Connects to `https://<EC2_PUBLIC_IP>.sslip.io/mcp` using `serverUrl` and `Authorization: Bearer am_pat_...` (with optional `X-Agent-Id`).
- **Switching**: Keep both entries in `mcp_config.json` (e.g. `"agentmemory"` for cloud and `"agentmemory-local"` for offline STDIO) or toggle between `serverUrl` and `command`.

---

## 2. MCP Server Changes

- **Transport Implementation**:
  - Updated `mcp_server/agentmemory_mcp/server.py` and `mcp_server/run_server.py` to support both `stdio` and `streamable-http` (`--transport stdio|streamable-http` or `AGENTMEMORY_MCP_TRANSPORT`).
  - Uses `mcp.server.mcpserver.MCPServer.streamable_http_app()` (`mcp>=2.0.0,<3.0.0`, tested on `2.3.0`) served via Uvicorn on `0.0.0.0:8765` at `/mcp`.
  - Added unauthenticated `GET /health` liveness endpoint for Docker/Caddy healthchecks.
- **Authentication (Per-User Token Pass-Through)**:
  - Added `AuthPassThroughMiddleware` in `mcp_server/agentmemory_mcp/server.py` to extract `Authorization: Bearer <token>` and optional `X-Agent-Id` from every HTTP request into `contextvars.ContextVar` (`_request_token`, `_request_agent_id` in `backend_client.py`).
  - Unauthenticated requests to `/mcp` are rejected with `401 Unauthorized` + `WWW-Authenticate: Bearer` when `AGENTMEMORY_MCP_REQUIRE_AUTH=true` (default).
- **Session & State Isolation**:
  - Replaced the single global `_project_cache` with `_project_caches` keyed by a non-reversible SHA-256 `token_fingerprint` with a bounded TTL (`AGENTMEMORY_PROJECT_CACHE_TTL=60`), preventing cross-user project-list leakage.
  - `MemoryBackendClient._build_headers()` resolves the per-request token dynamically on every backend call.
- **DNS Rebinding Protection**:
  - Configured `TransportSecuritySettings` via `AGENTMEMORY_MCP_DNS_REBINDING_PROTECTION`, `AGENTMEMORY_MCP_ALLOWED_HOSTS`, and `AGENTMEMORY_MCP_ALLOWED_ORIGINS` so requests behind Caddy (`*.sslip.io` or custom domains) are accepted safely.

---

## 3. FastAPI Backend Changes

- **Revocable Personal Access Tokens (PATs)**:
  - Added `ApiToken` ORM model (`backend/app/models/entities.py`) and additive Alembic migration `2a7f4e9c1b30_add_api_tokens.py`.
  - Added `generate_api_token()` and `hash_api_token()` (`am_pat_...`, SHA-256 hashed) in `backend/app/core/security.py`.
  - Updated `get_current_user` in `backend/app/api/deps.py` to accept both existing JWTs and `am_pat_` PATs, enforcing active/non-revoked/non-expired checks and recording `last_used_at`.
  - Added `GET /api/v1/tokens`, `POST /api/v1/tokens`, and `DELETE /api/v1/tokens/{token_id}` in `backend/app/api/routes/tokens.py`.
- **Production Configuration, Lifecycle & Health**:
  - Added `log_level`, `expose_docs`, `db_pool_size`, `db_max_overflow`, `db_pool_recycle`, `mcp_public_url`, and `is_production` to `backend/app/config.py`.
  - Updated `backend/app/database/session.py` with connection pooling parameters and `close_connections()` for graceful shutdown.
  - Replaced `@app.on_event("startup")` with FastAPI `lifespan` in `backend/app/main.py` and added root `GET /health` liveness check.
  - Updated `backend/app/api/routes/system.py` to redact internal DB endpoints when `APP_ENV=production` and report configured MCP status.

---

## 4. Frontend Changes

- **API Base URL**: Updated `frontend/src/services/api.ts` to default to relative `/api/v1` in production builds (`import.meta.env.PROD`) while keeping `http://127.0.0.1:8000/api/v1` in local `vite dev`.
- **Settings UI**: Updated `frontend/src/pages/SettingsPage.tsx` and `frontend/src/services/authService.ts` to display the live Streamable HTTP `/mcp` configuration (`window.location.origin + '/mcp'`) and provide Personal Access Token generation, one-time copy, listing, and revocation.
- **Static SPA Hosting**: Added `frontend/nginx.conf` with `try_files $uri $uri/ /index.html` for React Router refresh support, gzip compression, asset caching, and `/healthz`.

---

## 5. Database & Infrastructure Changes

- **Dockerfiles**:
  - `backend/Dockerfile` + `backend/entrypoint.sh`: Python 3.12-slim, CPU-only PyTorch, non-root `appuser`, automatic `alembic upgrade head` on startup, single Uvicorn worker with `--proxy-headers`.
  - `mcp_server/Dockerfile`: Python 3.12-slim, non-root `mcpuser`, runs Streamable HTTP on port `8765`.
  - `frontend/Dockerfile`: Multi-stage Node 22 build → Nginx 1.27 Alpine static server.
- **Compose & Volumes**:
  - `docker-compose.yml`: Internal bridge network `agentmemory_net`, persistent volumes `pgdata`, `mongodata`, `hf_cache`, `caddy_data`, `caddy_config`; healthcheck-gated `depends_on`; `restart: unless-stopped`; memory limits tuned for `t3.large` (8 GB RAM).
  - `docker-compose.dev.yml`: Optional local development override exposing DB ports and localhost CORS.
- **Reverse Proxy**: `caddy/Caddyfile` with `{$DOMAIN::80}` (supports `<EC2_PUBLIC_IP>.sslip.io` automatic Let's Encrypt HTTPS), `flush_interval -1` for `/mcp` streaming, 2 MB body limit, and security headers.

---

## 6. Security Changes

- **No Public DB/Internal Ports**: Only `80` and `443` (and SSH `22` restricted to your IP) are exposed in AWS; PostgreSQL, MongoDB, FastAPI, and MCP communicate strictly over `agentmemory_net`.
- **Revocable Credentials**: IDE agents use `am_pat_...` tokens stored as SHA-256 hashes in PostgreSQL and revocable per device without rotating `JWT_SECRET`.
- **No Secrets in Git**: `.env.example` templates provided at root, `backend/`, `mcp_server/`, and `frontend/`.

---

## 7. Testing Results

### Executed Locally (Verified Passing)
- **MCP Server Unit & Streamable HTTP Tests**: `35 passed` (`pytest mcp_server/tests/test_mcp_server.py mcp_server/tests/test_streamable_http.py -v`) — covers all 30 existing STDIO/tool tests plus 5 new Streamable HTTP tests (401 rejection, `/health`, per-user token pass-through isolation, `tools/list` over Streamable HTTP, and `ContextVar` header binding).
- **Frontend Production Build**: `tsc -b && vite build` exited `0` (`dist/` built cleanly with all TypeScript checks passing).
- **Backend App & Security Import Check**: `create_app()` loaded `50` routes and `generate_api_token` / `hash_api_token` passed assertions.

### Not Executed Locally (Require Live PostgreSQL + MongoDB / EC2)
- **Backend Pytest Suite** (`backend/tests/`, including `test_cloud_auth.py`): Requires running PostgreSQL (`pgvector`) and MongoDB instances (Docker Desktop daemon was not running on the local Windows machine). Run on EC2 or with Docker via `docker compose exec backend pytest`.
- **Docker Compose Build & Live EC2 HTTPS / Fresh-Session E2E**: To be verified during **Stage 6** on the EC2 instance following `docs/AWS_EC2_DEPLOYMENT_GUIDE.md`.

---

## 8. File-by-File Change Summary

### New Files
| File | Purpose |
| :--- | :--- |
| `backend/alembic/versions/2a7f4e9c1b30_add_api_tokens.py` | Additive Alembic migration for `api_tokens` table |
| `backend/app/api/routes/tokens.py` | `GET/POST/DELETE /api/v1/tokens` PAT endpoints |
| `backend/tests/test_cloud_auth.py` | Tests for `/health`, PAT lifecycle, and production redaction |
| `backend/Dockerfile`, `backend/entrypoint.sh`, `backend/.dockerignore` | Production FastAPI container |
| `mcp_server/Dockerfile`, `mcp_server/.dockerignore` | Production Streamable HTTP MCP container |
| `mcp_server/tests/test_streamable_http.py` | Tests for Streamable HTTP auth, isolation, and tool discovery |
| `frontend/Dockerfile`, `frontend/.dockerignore`, `frontend/nginx.conf`, `frontend/.env.example` | Multi-stage React build + Nginx SPA container |
| `caddy/Caddyfile` | Reverse proxy with automatic HTTPS and `/mcp` streaming |
| `docker-compose.yml`, `docker-compose.dev.yml`, `.env.example` | Cloud and local-dev Compose orchestration |
| `docs/AWS_EC2_DEPLOYMENT_GUIDE.md` | Step-by-step EC2 deployment & operations guide |
| `docs/AWS_MIGRATION_CHANGELOG.md` | This migration report |

### Modified Files
| File | Reason |
| :--- | :--- |
| `backend/app/config.py` | Added logging, DB pool, `expose_docs`, `mcp_public_url`, `is_production` |
| `backend/app/database/session.py` | Added pool sizing/recycling and `close_connections()` |
| `backend/app/models/entities.py` | Added `ApiToken` model |
| `backend/app/core/security.py` | Added `generate_api_token()` and `hash_api_token()` |
| `backend/app/api/deps.py` | Added `am_pat_` Bearer authentication in `get_current_user` |
| `backend/app/schemas/api.py` | Added `ApiTokenCreate`, `ApiTokenOut`, `ApiTokenCreatedOut` |
| `backend/app/main.py` | Added `lifespan`, `/health`, `tokens.router`, configurable docs/logging |
| `backend/app/api/routes/system.py` | Redacted internal DB endpoints in production; updated MCP status |
| `backend/tests/conftest.py` | Added `api_tokens` to test truncation list |
| `backend/.env.example` | Documented new backend config variables |
| `mcp_server/pyproject.toml` | Pinned `mcp[cli]>=2.0.0,<3.0.0`, added `uvicorn` and `starlette` |
| `mcp_server/agentmemory_mcp/config.py` | Added Streamable HTTP, auth pass-through, and DNS rebinding settings |
| `mcp_server/agentmemory_mcp/backend_client.py` | Added `ContextVar` per-request token & `X-Agent-Id` pass-through |
| `mcp_server/agentmemory_mcp/server.py` | Added `AuthPassThroughMiddleware`, `create_http_app()`, per-user cache, dual transport `main()` |
| `mcp_server/run_server.py` | Added `--transport`, `--host`, `--port` CLI flags |
| `mcp_server/.env.example` | Documented `AGENTMEMORY_MCP_*` variables |
| `frontend/src/services/api.ts` | Defaulted production `API_BASE_URL` to relative `/api/v1` |
| `frontend/src/services/authService.ts` | Added `listApiTokens`, `createApiToken`, `revokeApiToken` |
| `frontend/src/pages/SettingsPage.tsx` | Updated MCP snippet to Streamable HTTP and added PAT management UI |
