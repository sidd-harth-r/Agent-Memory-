# Project Handover — Dependencies & Work Done

This document summarizes all dependencies, completed work across Milestones 1–4, verification results, and remaining scope for anyone taking over **AgentMemory** for further development.

---

## 1. Dependencies

### Infrastructure & Runtime
| Component | Version / Spec | Purpose |
|---|---|---|
| Python | 3.13 (tested with `.venv` in `backend/.venv`) | Backend runtime |
| Node.js | 24 (with npm) | Frontend build & dev server |
| PostgreSQL + `pgvector` | PostgreSQL 16 + pgvector 0.8.7 (dev container `pgvector/pgvector:pg16` on port `5433`) | Authoritative relational store, permissions, and 384-dim HNSW vector index |
| MongoDB | 9.0 (`mongodb://localhost:27017`) | Append-only observability (`retrieval_traces`, `memory_events`) |
| Embedding Model | `BAAI/bge-small-en-v1.5` (384 dimensions, CPU) | Local sentence embeddings (~130 MB cached in `HF_HOME=./.cache/hf`) |

### Backend Python Packages (`backend/requirements.txt`)
| Package | Version | Role |
|---|---|---|
| `fastapi` | `0.115.6` | REST API framework (`/api/v1`) |
| `uvicorn[standard]` | `0.34.0` | ASGI server |
| `pydantic` / `pydantic-settings` | `2.10.4` / `2.7.1` | Request/response schemas and env config |
| `email-validator` | `2.2.0` | Email validation in Pydantic schemas |
| `SQLAlchemy` | `2.0.36` | ORM and query builder |
| `alembic` | `1.14.0` | Database schema migrations |
| `psycopg[binary]` | `3.2.3` | PostgreSQL driver |
| `pgvector` | `0.3.6` | SQLAlchemy `Vector` type & cosine distance |
| `pymongo` | `4.10.1` | MongoDB client for traces and events |
| `PyJWT` | `2.10.1` | Stateless JWT bearer authentication |
| `bcrypt` | `4.2.1` | Password hashing |
| `python-multipart` | `0.0.20` | Form data support |
| `sentence-transformers` | `3.3.1` | Local embedding model loader (requires CPU `torch==2.6.0`) |
| `numpy` | `>=1.26,<3` | Vector math |
| `pytest` / `httpx` | `8.3.4` / `0.28.1` | Test suite and FastAPI `TestClient` |

### Frontend Packages (`frontend/package.json`)
| Package | Version | Role |
|---|---|---|
| `react` / `react-dom` | `^19.0.0` | UI framework |
| `react-router-dom` | `^6.28.0` | Client-side routing & `RequireAuth` guard |
| `axios` | `^1.21.1` | HTTP client with JWT interceptor & error normalization |
| `recharts` | `^2.15.0` | Analytics & evaluation charts |
| `lucide-react` | `^1.72.0` | Icons |
| `@fontsource/overpass` / `@fontsource/overpass-mono` | `^5.3.0` | Design-system typography |
| `tailwindcss` / `postcss` / `autoprefixer` | `^3.4.17` / `^8.5.32` / `^10.6.2` | Styling |
| `typescript` / `vite` / `eslint` | `~5.7.2` / `^6.2.0` / `^9.21.0` | Build, type-checking, linting |

---

## 2. Work Done (Milestones 1–4)

### Milestone 1 — Repository Audit & Database Design
- Audited the initial frontend-only repo and documented the schema in [database.md](./database.md) and [implementation_audit.md](./implementation_audit.md).
- Implemented 14 SQLAlchemy ORM tables + lookup reference data in `backend/app/models/entities.py`.
- Created the Alembic baseline migration (`backend/alembic/versions/1d915e05b25c_baseline_schema.py`) including `pgvector`, `vector(384)` HNSW index, sequences for human codes (`M-0142`, `TR-10326`), CHECK constraints, and downgrade/upgrade round-trip.

### Milestone 2 — Backend Foundation
- Built the FastAPI application (`backend/app/main.py`) with CORS, consistent error handlers (`app/core/errors.py`), and environment config (`app/config.py`).
- Implemented JWT authentication + `bcrypt` password hashing (`app/core/security.py`, `app/api/routes/auth.py`).
- Centralized all authorization and SQL access-scope predicates in `backend/app/services/access.py`.
- Implemented CRUD and management routes for users, projects (with member management), agents (registration, permissions, project association), and real `/system/health` checks.

### Milestone 3 — Core Memory Engine
- **Ingestion (`app/engine/ingestion.py` & `rules.py`):** Validation (including secret detection), rule-based classification, importance & confidence scoring, embedding generation (`app/engine/embeddings.py`), vector-nominated + lexically-confirmed duplicate/conflict detection, and explicit persistence decisions (`stored`, `merged`, `rejected`, `superseded`, `held_for_review`).
- **Lifecycle (`app/engine/lifecycle.py`):** Versioned updates, soft delete, feedback updates, consolidation, decay, and open-conflict resolution.
- **Retrieval & Ranking (`app/engine/retrieval.py` & `ranking.py`):** Access-scoped HNSW search, lifecycle filtering, 5-factor adaptive ranking (`Similarity`, `Importance`, `Recency`, `Confidence`, `AccessFrequency`) with vector-only baseline comparison, runtime-configurable weights (`PATCH /settings`), and MongoDB trace/event logging (`app/services/events.py`).
- **Observability APIs (`app/api/routes/observability.py`):** Overview KPIs, analytics series, retrieval traces, lifecycle events, notifications, and evaluation endpoint.

### Milestone 4 — Seed, Frontend Integration & Verification
- **Seed & Evaluation:** Built `backend/app/seed/` to populate 36 memories and 258 traced searches through the real Memory Engine (including merges, rejections, supersessions, and held conflicts), plus 16 labelled queries in `backend/app/evaluation/labelled_queries.json`.
- **Frontend Integration:** Removed all in-browser mock stores and wired all 9 Memory Observatory routes (`/overview`, `/memories`, `/search`, `/projects`, `/agents`, `/traces`, `/lifecycle`, `/analytics`, `/settings`) plus `/login` and public `/` cover page to `/api/v1` via `frontend/src/services/`.
- **Verification:**
  - Backend: **64 `pytest` tests** passing against real PostgreSQL + pgvector, MongoDB, and `BAAI/bge-small-en-v1.5` (`test_m1_schema.py`, `test_m2_api.py`, `test_m3_rules_ranking.py`, `test_m3_engine.py`, `test_m4_scenario.py`).
  - Frontend: `tsc -b` (0 errors), `eslint src` (0 errors), `vite build` succeeds, and headless browser checks at 1440px and 390px passed with no console/API errors.
  - Evaluation: Adaptive ranking improved MRR from **0.867 → 0.967** and reduced outdated memories in top-3 from **6 → 0** across the scored labelled queries (see [testing_and_evaluation.md](./testing_and_evaluation.md)).

---

## 3. Remaining Work (Milestone 5+ Handover Scope)

The following items are intentionally out of scope of Milestones 1–4 and ready for the next phase:
- **MCP Server & Tools:** Expose `memory_store`, `memory_search`, `memory_get`, `memory_update`, `memory_delete`, `memory_consolidate`, and `memory_feedback` over Model Context Protocol (engine functions already accept `Session` + `User` for clean reuse).
- **External Agent Framework Integrations:** Adapters for LangGraph / CrewAI / AutoGen / custom agent SDKs.
- **Benchmark Automation:** Automated evaluation harness beyond the 16-query scenario sanity check.
- **Deployment & Scaling:** Dockerfiles / Compose for the full stack, production secrets/TLS, and distributed/background worker queues if needed.

---

## 4. Important Notes for the Next Developer
- **Low-memory host workaround:** `backend/app/__init__.py` caps OpenBLAS/torch thread pools to avoid `MemoryError` on constrained machines.
- **Single source of truth for permissions:** Never add ad-hoc permission checks in route handlers — all access rules live in `backend/app/services/access.py`.
- **Pure engine rules:** Keep `backend/app/engine/rules.py` and `ranking.py` free of DB/model imports so they stay fast and unit-testable.
- **Test DB safety:** Tests use `TEST_DATABASE_URL` (`agentmemory_test`) and `TEST_MONGO_DB` (`agentmemory_test`) and refuse to run against the development database.
