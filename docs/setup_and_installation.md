# Setup and Installation (development)

Tested on Windows 11 with Python 3.13, Node 24, Docker Desktop and a local MongoDB service.

## 1. Databases

**PostgreSQL 16 + pgvector** (development container; this is not deployment configuration):

```bash
docker run -d --name agentmemory-postgres -e POSTGRES_USER=agentmemory -e POSTGRES_PASSWORD=agentmemory_dev \
  -e POSTGRES_DB=agentmemory -p 5433:5432 -v agentmemory_pgdata:/var/lib/postgresql/data \
  --restart unless-stopped pgvector/pgvector:pg16
docker exec agentmemory-postgres psql -U agentmemory -d agentmemory -c "CREATE DATABASE agentmemory_test;"
```

**MongoDB**: any local MongoDB on `mongodb://localhost:27017` (configured as a `Manual` / on-demand Windows service: run `net start MongoDB` to start and `net stop MongoDB` to stop in an Administrator terminal).

## 2. Backend

```bash
cd backend
py -3.13 -m venv .venv
# CPU-only torch first, then the rest (--no-compile avoids a MemoryError on low-memory machines)
.venv/Scripts/python -m pip install --no-compile torch==2.6.0 --index-url https://download.pytorch.org/whl/cpu
.venv/Scripts/python -m pip install --no-compile -r requirements.txt
cp .env.example .env            # then set JWT_SECRET to a long random string
.venv/Scripts/alembic upgrade head
.venv/Scripts/python -m app.seed.run --reset    # optional: load the PRD scenario through the engine (~1–3 min)
.venv/Scripts/python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

The first run downloads `BAAI/bge-small-en-v1.5` (~130 MB) into `HF_HOME` (configured as `./.cache/hf` in `.env.example` so model weights stay in the project workspace). The model loads in the background at startup; `/system/health` shows `loading` until it is ready.

Environment (`backend/.env`):

| Variable | Purpose |
|---|---|
| `DATABASE_URL`, `TEST_DATABASE_URL` | PostgreSQL (tests refuse to run against the development database) |
| `MONGO_URL`, `MONGO_DB`, `TEST_MONGO_DB` | MongoDB |
| `JWT_SECRET`, `JWT_EXPIRES_MINUTES` | Token signing (≥ 32 chars; never committed) |
| `EMBEDDING_MODEL`, `EMBEDDING_DIMENSIONS` | Must match the `vector(n)` column; changing them needs a migration and re-embedding |
| `HF_HOME` | Model cache location |
| `CORS_ORIGINS` | Comma-separated frontend origins |

## 3. Frontend

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
```

Optional `frontend/.env`: `VITE_API_BASE_URL=http://127.0.0.1:8000/api/v1`.

Seeded demo accounts (development only, password `agentmemory-demo`): `ananya@agentmemory.dev` (Developer A), `daniel@agentmemory.dev` (B), `priya@agentmemory.dev` (C), `marcus@agentmemory.dev`, `sofia@agentmemory.dev`.

## 4. Tests

```bash
cd backend && .venv/Scripts/python -m pytest          # PostgreSQL test DB + MongoDB test DB, real embedding model
cd frontend && npx tsc -b && npx eslint src && npm run build
```

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| `OpenBLAS error: Memory allocation still failed` or a segfault loading the model | Low free memory. Thread pools are capped in `app/__init__.py`; close memory-heavy applications or enlarge the page file |
| MongoDB `ServerSelectionTimeoutError` | The MongoDB service stopped (it was killed under memory pressure on the development machine). Run `net start MongoDB` as administrator |
| Frontend shows "The AgentMemory API is not reachable" | Start uvicorn on port 8000, or set `VITE_API_BASE_URL` |
