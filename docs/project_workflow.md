# Project Workflow

How AgentMemory was built through Milestones 1–4, and how to work on it.

## Milestone sequence

| Milestone | Scope | Exit criteria |
|---|---|---|
| 1. Audit and database design | Repository audit, schema, models, schemas, migrations | `docs/implementation_audit.md`, `docs/database.md`, migration round-trip and model tests green |
| 2. Backend foundation | FastAPI, auth, authorization, users/projects/agents, health, CORS, errors | `tests/test_m2_api.py` green |
| 3. Memory Engine | Ingestion pipeline, scoring, embeddings, duplicates, conflicts, lifecycle, retrieval, ranking, traces | `tests/test_m3_*` green, `docs/memory_engine.md` |
| 4. Frontend integration | Seed through the engine, API layer, login, every page on real endpoints | `tests/test_m4_scenario.py` green, `tsc`, `eslint`, `vite build` clean |
| 5. (not started) | MCP server, benchmark automation, Docker deployment | — |

## Day-to-day loop

1. Change a rule in `engine/rules.py` or `engine/ranking.py`, then add or adjust a unit test in `tests/test_m3_rules_ranking.py`.
2. Run `pytest` (unit tests take seconds; integration tests load the real model once per run).
3. For data changes, add an Alembic revision (`alembic revision --autogenerate -m "..."`, review it, then `alembic upgrade head`).
4. Re-seed the development database when the scenario should reflect the change: `python -m app.seed.run --reset`.
5. Check the Observatory at `http://localhost:5173` while signed in as one of the seeded developers.
6. Update `docs/implementation_status.md` and the relevant document.

## Conventions

- Engine decision logic stays pure (no database, no model) so it remains unit-testable.
- Every access rule lives in `services/access.py`; routes never hand-roll permission checks.
- PostgreSQL is authoritative; MongoDB documents are observability and may be lost without corrupting state.
- Never document a planned feature as implemented; deferred items are listed in `implementation_status.md`.
- Honest evaluation: labelled relevance in `evaluation/labelled_queries.json` is fixed by the scenario; weights may be tuned, labels are not changed to flatter results.
