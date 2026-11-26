# Architecture

AgentMemory is a **modular monolith** (PRD NFR-02): one FastAPI process with clear internal boundaries, two data stores, and a React single-page Observatory.

```text
 Memory Observatory (React + Vite, :5173)        AI agents (REST today; MCP in Milestone 5)
            │  Axios, Bearer JWT                          │
            └──────────────────┬──────────────────────────┘
                               ▼
                 FastAPI app  /api/v1  (:8000)
   ┌───────────────────────────────────────────────────────────────┐
   │ api/routes      auth · users · projects · agents · memories ·   │
   │                 search · observability · settings · system      │
   │ api/deps        current user, pagination                         │
   │ services        access (authorisation rules) · events (MongoDB)  │
   │                 serializers                                       │
   │ engine          ingestion · retrieval · lifecycle                 │
   │                 rules · ranking · text (pure, unit-tested)        │
   │                 embeddings (only module that knows the model)     │
   │                 engine_settings (weights / thresholds)            │
   │ models          SQLAlchemy ORM          schemas  Pydantic I/O      │
   └───────────────┬───────────────────────────────┬──────────────────┘
                   ▼                               ▼
     PostgreSQL 16 + pgvector (:5433)        MongoDB (:27017)
     authoritative records, vectors          retrieval_traces, memory_events
```

## Layer responsibilities

| Layer | Owns | Never does |
|---|---|---|
| Routes | HTTP shape, status codes, pagination parameters | Business rules |
| `services/access.py` | Every read/write permission decision and the SQL access predicate | — |
| `engine/*` | Memory governance: ingestion decisions, ranking, lifecycle | HTTP concerns |
| `engine/rules.py`, `ranking.py` | Pure decision functions | Database or model access |
| `engine/embeddings.py` | Model loading, vectors, content hashing | Anything else |
| `services/events.py` | Writing/reading MongoDB documents, best-effort | Holding authoritative state |

## Key decisions

| Decision | Reason |
|---|---|
| PostgreSQL authoritative, MongoDB for traces/events only | Ownership, permissions and lifecycle need transactions and constraints; trace and event documents are variable-shaped and append-only |
| pgvector in the same database as the records | The access-control join runs in the same query as the vector search (no post-filtering) |
| UUID keys plus human codes (`M-0142`, `TR-10326`) | Codes keep the UI and the demo story readable; UUIDs stay internal |
| Rule-based classification/scoring/conflict heuristics | Transparent, testable and explainable to a reviewer; an LLM judge can replace them behind the same functions |
| JWT bearer tokens, stateless | No session table needed; MCP agent credentials come in Milestone 5 |
| Engine weights/thresholds in `system_settings` | Runtime-configurable from the Settings page; defaults stay in code |
| Thread caps for OpenBLAS/torch in `app/__init__.py` | The development machine has very little free commit memory |

## Request flows

**Ingestion** — `POST /memories` → access check → `engine.ingestion.ingest` (validate → classify → score → embed → nearest neighbours in pgvector → duplicate / conflict verdicts → decision) → PostgreSQL commit → MongoDB events.

**Retrieval** — `POST /memories/search` → access scope (user ∩ agent) → `engine.retrieval.search` (query embedding → HNSW search with the scope predicate → lifecycle filter → adaptive ranking + baseline rank → top-K) → access log rows + trace document.

## Out of scope (not implemented)

MCP server/tools, external agent framework integrations, benchmark automation, Docker deployment, production deployment, distributed services. Service boundaries (engine functions take a `Session` and a `User`) are designed so an MCP server can call the same functions.
