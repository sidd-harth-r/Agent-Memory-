# Implementation Audit — Milestone 1

_Date: 2026-11-13. Scope: Milestones 1–4 (audit + DB design, backend foundation, Memory Engine, frontend integration). MCP, Docker deployment, benchmark automation and production deployment are out of scope._

## 1. Repository state at audit time

| Path | Contents |
|---|---|
| `AgentMemory_PRD.md` (copied to `docs/PRD.md`) | Product requirements v1.0 |
| `PRODUCT.md`, `DESIGN.md`, `.impeccable/` | Product context and design system for the Memory Observatory UI |
| `frontend/` | React 19 + TypeScript + Vite 6 + Tailwind 3 + React Router 6 + Recharts 2 + Axios + Lucide |
| `backend/` | **Did not exist.** No backend code, no migrations, no database documentation |

No git repository is initialised.

## 2. Existing frontend modules

| Route | Page | Data it shows / interactions |
|---|---|---|
| `/` | `CoverPage` | Animated timetable of memory M-0142 (`getMemory('M-0142')`, `getMemory('M-0087')`), live ranking comparison (`searchMemories`), links to all pages |
| `/overview` | `OverviewPage` | KPIs, service map station counts, growth/retrieval series, type/importance/lifecycle distributions, recent events, active agents, project activity, infrastructure health |
| `/memories` | `MemoriesPage` + `MemoryDrawer` + `MemoryFormDialog` | Search, type/status/project/scope/importance/confidence filters, sort, pagination, detail (versions, related, access history, lifecycle history), create, edit (new version), delete (confirm) |
| `/search` | `SearchPage` | Query as an agent, project scope, top-K, pipeline stages with timings, adaptive results with 5-factor breakdown, vector-baseline comparison, live re-ranking with weights |
| `/projects` | `ProjectsPage` | Project list, create dialog (members + agents), detail drawer (members, agents, shared vs personal memory, activity) |
| `/agents` | `AgentsPage` | Agent list/filter, detail drawer (permissions, projects, 14-day retrieval chart, contributions, recent operations) |
| `/traces` | `TracesPage` | Trace list (filters, pagination), trace detail (stages, candidates, factor scores, why-first explanation) |
| `/lifecycle` | `LifecyclePage` | State counts, ingestion pipeline counts, event categories, event detail, version/supersession chains |
| `/analytics` | `AnalyticsPage` | Growth, retrievals, latency, duplicates/consolidation, distributions, Precision@K / Recall@K / MRR vs baseline |
| `/settings` | `SettingsPage` | Profile, project preference, memory thresholds, embedding model, ranking weights (live preview), API info, MCP info, DB health, security toggles |

Shell: sidebar, top bar (project selector, command palette, notifications, profile menu with "Reset demo data"), toasts.

## 3. Mock-data dependencies (to be removed in Milestone 4)

| Module | Role today | Replacement |
|---|---|---|
| `data/mockData.ts` | Authored users, agents, projects, 36 memories, lifecycle events, notifications, infrastructure | Backend seed script (`backend/app/seed/`) → PostgreSQL/MongoDB via the real Memory Engine |
| `data/generate.ts` | Derived traces, access counts, routine events, daily series | Real traces (MongoDB), access log (PostgreSQL), SQL/aggregation series |
| `data/queries.ts` | Labelled evaluation queries + example queries | Labelled set moves to backend (`evaluation/labelled_queries.json`); example query text stays as UI copy |
| `data/clock.ts` (`DEMO_NOW`) | Fixed demo clock | Real time |
| `utils/ranking.ts` | Keyword similarity + ranking simulation | Backend embedding + ranking; frontend keeps only display helpers |
| `services/store.ts`, `client.ts#simulate` | In-memory store with fake latency | Axios API client |
| `hooks/useDirectory.ts` | Synchronous id→entity maps from the store | Cached `GET /api/v1/directory` |
| Hard-coded IDs (`u-ananya`, `a-frontend`, `p-platform`, `M-0142`) | Defaults | Current user from `/auth/me`; defaults resolved from API; memory **codes** M-0142 / M-0087 kept stable by the seed |

## 4. Required API surface (derived from the pages above)

Auth: register, login, me. Users: profile get/update, directory. Projects: list, create, get, update, members add/remove, memories, agents. Agents: list, register, get, update (permissions, projects). Memories: list (filters/sort/pagination), create (ingestion), get (by UUID or code), update (versioned), delete (soft), history, versions, related, access log, feedback, consolidate, conflicts list/resolve. Search: adaptive + baseline. Traces: list, get. Lifecycle: events list, event get, decay run. Dashboard: overview, analytics series, evaluation. Settings: ranking weights + thresholds get/update, embedding config. System: health. Notifications.

## 5. Missing functionality (all of it, at audit time)

Persistence, authentication, authorisation, real embeddings, vector search, ranking on real data, duplicate/conflict detection, lifecycle transitions, traces, health checks, seed data, tests, documentation beyond PRD.

## 6. Environment findings and decisions (confirmed with the user)

| Item | Finding | Decision |
|---|---|---|
| PostgreSQL + pgvector | Not installed | Local **dev** container `pgvector/pgvector:pg16` via Docker Desktop with a named volume (not deployment work) |
| MongoDB | 9.0 running as a Windows service | Used for `retrieval_traces` and `memory_events` |
| Python | 3.10, 3.13 | 3.13 virtualenv in `backend/.venv` |
| Embedding model | — | `BAAI/bge-small-en-v1.5`, 384 dimensions, CPU; model cache on D: (`.cache/hf`) because C: has ~15 GB free |
| Authentication UI | None in the frontend | Add a Sign-in/Register page; seeded accounts for Developers A, B, C |

## 7. Implementation plan

1. **M1** — this audit, `docs/database.md`, SQLAlchemy models, Pydantic schemas, Alembic baseline migration, model + migration tests.
2. **M2** — FastAPI app, config, JWT auth (bcrypt), dependencies for current user/permissions, users/projects/agents/memories CRUD routes, consistent errors, CORS, pagination, API tests.
3. **M3** — Memory Engine services (validation, classification, scoring, embedding, duplicate, conflict, persistence decision, lifecycle, retrieval, ranking, traces), engine tests.
4. **M4** — seed script, frontend API layer + login, page-by-page replacement of mock services, end-to-end scenario test, documentation.

Each milestone ends with tests, documentation and `docs/implementation_status.md` updates.
