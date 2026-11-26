# AgentMemory Documentation

Index of all product, architecture, implementation, and handover documentation for **AgentMemory** and the **Memory Observatory** dashboard.

## Handover & Status
- [handover.md](./handover.md) — **Start here for handover:** complete dependencies, work done (Milestones 1–4), verification summary, and remaining Milestone 5+ scope.
- [implementation_status.md](./implementation_status.md) — Milestone-by-milestone checklist, test counts, and deferred items.
- [implementation_audit.md](./implementation_audit.md) — Milestone 1 repository audit and implementation plan.

## Product & Design
- [PRD.md](./PRD.md) — Product Requirements Document (v1.0) covering requirements, ranking formula, lifecycle states, and §8.3 demo scenario.
- [PRODUCT.md](./PRODUCT.md) — Product positioning, users, operating context, and core principles.
- [DESIGN.md](./DESIGN.md) — Memory Observatory design system (*The Midnight Transit Diagram*): color tokens, typography, and component specs.

## Architecture & Engineering
- [architecture.md](./architecture.md) — Modular monolith overview, layer responsibilities, key decisions, and ingestion/retrieval request flows.
- [database.md](./database.md) — PostgreSQL + pgvector relational/vector schema and MongoDB observability collections.
- [memory_engine.md](./memory_engine.md) — Core Memory Engine: validation, classification, scoring, embeddings, duplicate/conflict detection, lifecycle transitions, and adaptive ranking.
- [api_documentation.md](./api_documentation.md) — REST API reference (`/api/v1`) for auth, users, projects, agents, memories, search, observability, and settings.
- [frontend_integration.md](./frontend_integration.md) — Milestone 4 frontend integration: API services, mappers, auth guard, and page-to-endpoint mapping.

## Setup, Workflow & Testing
- [setup_and_installation.md](./setup_and_installation.md) — Local development setup for PostgreSQL + pgvector, MongoDB, FastAPI backend, and React frontend.
- [project_workflow.md](./project_workflow.md) — Milestone sequence, day-to-day development loop, and engineering conventions.
- [testing_and_evaluation.md](./testing_and_evaluation.md) — Backend `pytest` suite (64 tests), frontend checks, browser verification, and retrieval evaluation against the vector baseline.
- [demo_script.md](./demo_script.md) — Guided live walkthrough script for the Memory Observatory.
