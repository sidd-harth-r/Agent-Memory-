# Testing and Evaluation

_Last run: 2026-11-13, Windows 11, Python 3.13, PostgreSQL 16.15 + pgvector 0.8.7 (Docker), MongoDB 9.0.4, BAAI/bge-small-en-v1.5 on CPU._

## Backend: `pytest` — 64 passed

The tests use a dedicated PostgreSQL database (`agentmemory_test`, migrated with Alembic at session start, truncated before every test) and a dedicated MongoDB database. Integration tests use the real embedding model; nothing is mocked.

| File | Tests | Covers |
|---|---|---|
| `test_m1_schema.py` | 11 | All tables, `vector(384)` column + HNSW index, memory-type reference data, unique email/code, shared-requires-project and score-range CHECK constraints, membership cascade, cosine query, sequences, **migration downgrade → upgrade round-trip** |
| `test_m2_api.py` | 13 | Register/login/me, wrong password, duplicate email, missing/invalid token, validation-error shape, profile update, project CRUD + membership + **non-member gets 404**, member cannot manage, owner cannot be removed, duplicate project name, agent registration + permission validation + project association + cross-user visibility, directory scoping, **real health checks**, CORS allow/deny, 404 shape |
| `test_m3_rules_ranking.py` | 20 | Validation incl. secret detection (API key, password, private key), classifier, importance boost/dampen, confidence evidence vs hedging, provided-confidence cap, **duplicate needs lexical confirmation**, new numeric values block merge, conflict on different values, supersession margin, weight normalisation, recency half-life, saturating access frequency, lifecycle filtering + baseline rank, importance reordering, similarity-only weights reproduce the baseline order, Precision/Recall/RR |
| `test_m3_engine.py` | 17 | Embedding shape and semantics, full pipeline steps, inferred classification, secret rejected and nothing stored, exact duplicate rejected + near-duplicate merged with corroboration, paraphrase not merged, **explicit supersession excludes the old memory from adaptive retrieval while the baseline still returns it**, low-confidence supersession held for review then resolved, heuristic conflict flagged and nothing overwritten, ranking + trace + access log, **outsider and personal-memory isolation (including through another user's agent)**, agent permission enforcement, versioning + member cannot edit + feedback + history + soft delete, consolidation, **decay never by age alone**, configurable weights, **persistence across an app restart** |
| `test_m4_scenario.py` | 3 | **The PRD §8.3 scenario end to end through HTTP** (12 steps), response contracts for every field the frontend mappers read, dashboard KPIs equal database records, an outsider cannot reach anything (memory, history, project, overview, events, traces) |

## Frontend

| Check | Result |
|---|---|
| `tsc -b` (strict) | 0 errors |
| `eslint src` | 0 errors (6 fast-refresh / hook-dependency warnings) |
| `vite build` | succeeds |
| Browser run (Chrome headless, 1440 px): sign-in through the real form, all nine dashboard routes, Semantic Search including compare mode, proposing a memory (secret rejected with reason and steps, valid memory stored and opened) | no console errors, no failed API calls, no error states |
| Route guard | `/overview` while signed out redirects to `/login?next=…` |
| Per-user scoping in the UI | Priya sees 28 memories in 2 projects; Marcus sees 4 memories in 1 project |
| Mobile (390 px): login, overview, memories, search, lifecycle | no horizontal overflow, no page errors |

The frontend has no unit-test runner. Its API integration is verified by the backend contract tests in `test_m4_scenario.py` (the fields that `src/services/mappers.ts` reads) plus the browser run above.

## Retrieval evaluation (PRD §10)

Method: `POST /api/v1/analytics/evaluation` runs the labelled queries in `backend/app/evaluation/labelled_queries.json` over the seeded scenario. Each query is searched once; the same candidate set is ordered both by raw cosine (the **vector-only baseline**) and by AgentMemory's adaptive score. Ananya's account sees the relevant memories of 15 of the 16 labelled queries.

| Metric | K = 3 baseline | K = 3 adaptive | K = 5 baseline | K = 5 adaptive |
|---|---|---|---|---|
| Precision@K | 0.378 | 0.378 | 0.240 | 0.253 |
| Recall@K | 0.836 | 0.836 | 0.858 | 0.871 |
| MRR | 0.867 | **0.967** | 0.867 | **0.967** |
| Outdated memories returned in top K | 6 | **0** | 11 | **0** |

No query had a lower reciprocal rank under adaptive ranking. The improvements come from questions whose most similar memory is outdated: the pgvector index question (the baseline ranks the superseded IVFFlat memory M-0087 first) and "Which embedding model does the project use?" (the baseline ranks the superseded MiniLM decision M-0095 first).

_Earlier run (14 scored queries, before the embedding-model decision M-0095 → M-0143 was added to the seed): MRR 0.893 → 0.964, outdated in top 3: 3 → 0._

**How we got here (reported, not hidden).** The first measurement, with similarity used as raw cosine and access frequency min-max normalised per query, had adaptive ranking **worse** than the baseline (Precision@3 0.381 → 0.333, MRR 0.893 → 0.804). The cause: bge-small compresses cosine into roughly 0.5–0.8, so importance and recency outweighed it. Two principled changes followed. The PRD asks for normalised inputs, so similarity is now min-max normalised over the candidate set. Access frequency now uses a candidate-independent saturating scale (`1 − e^(−n/10)`). Labels and weights were **not** changed.

**Limits of this evaluation.** It is 14 queries over 36 memories, with labels written by the developers who wrote the scenario. It is a sanity check of the mechanism, not a benchmark; advanced benchmark automation is Milestone 5. Precision@K is capped by queries that have a single relevant memory.

**Latency.** 215 traced searches in the seed: p50 ≈ 118 ms end to end on this machine (CPU embedding while the machine was memory-constrained). The 150 ms p95 budget recorded in memory M-0141 has not been verified.

## How to reproduce

```bash
cd backend && .venv/Scripts/python -m pytest
.venv/Scripts/python -m app.seed.run --reset
# with the API running, signed in as ananya@agentmemory.dev:
curl -X POST "http://127.0.0.1:8000/api/v1/analytics/evaluation?k=3" -H "Authorization: Bearer <token>"
```
