# Database Design

AgentMemory uses two stores with a strict division of responsibility.

| Store | Role | Authoritative for |
|---|---|---|
| **PostgreSQL 16 + pgvector** | System of record | Users, projects, membership, agents, permissions, memories (content, scores, scope, lifecycle status), embeddings, versions, relationships, conflicts, feedback, access log, consolidations, settings |
| **MongoDB** | Observability documents | `retrieval_traces` (per-query candidate lists with factor scores and stage timings) and `memory_events` (lifecycle/ingestion event stream with variable detail payloads) |

A memory's state is never derived from MongoDB. If MongoDB is unavailable, writes to PostgreSQL still succeed; trace/event writes are skipped and the health endpoint reports MongoDB as degraded.

## 1. Entity–relationship diagram

```mermaid
erDiagram
  users ||--o{ project_members : "belongs to"
  projects ||--o{ project_members : "has"
  users ||--o{ projects : owns
  users ||--o{ agents : owns
  agents }o--o{ projects : "agent_projects"
  memory_types ||--o{ memories : classifies
  users ||--o{ memories : owns
  agents |o--o{ memories : "source agent"
  projects |o--o{ memories : "scope (shared)"
  memories ||--|| memory_embeddings : "has vector"
  memories ||--o{ memory_versions : "history"
  memories ||--o{ memory_relationships : "source/target"
  memories ||--o{ memory_conflicts : "involved in"
  memories ||--o{ memory_feedback : receives
  memories ||--o{ memory_access_log : "retrieved"
  memories ||--o{ memory_consolidations : "result of"
  memories |o--o| memories : "superseded_by / consolidated_into"
```

## 2. Tables

All primary keys are `UUID` (generated in the application with `uuid4`). Timestamps are `TIMESTAMPTZ` in UTC.

### users
| Column | Type | Constraints |
|---|---|---|
| id | uuid | PK |
| email | varchar(254) | unique, not null (stored lower-case) |
| display_name | varchar(120) | not null |
| role_title | varchar(120) | nullable (e.g. "Backend lead") |
| password_hash | varchar(255) | not null — bcrypt, never returned by the API |
| is_active | boolean | default true |
| is_seed | boolean | default false — marks seeded demonstration accounts |
| created_at, updated_at | timestamptz | not null |

### projects
| Column | Type | Constraints |
|---|---|---|
| id | uuid | PK |
| name | varchar(160) | unique, not null |
| description | text | default '' |
| owner_id | uuid | FK → users.id, not null |
| status | enum `project_status` (active, paused, archived) | default active |
| is_seed | boolean | default false |
| created_at, updated_at, last_activity_at | timestamptz | |

### project_members
| Column | Type | Constraints |
|---|---|---|
| project_id | uuid | PK part, FK → projects.id ON DELETE CASCADE |
| user_id | uuid | PK part, FK → users.id ON DELETE CASCADE |
| role | enum `project_role` (owner, maintainer, member, viewer) | not null |
| added_at | timestamptz | |

### agents
| Column | Type | Constraints |
|---|---|---|
| id | uuid | PK |
| name | varchar(120) | not null; unique per owner (`uq_agent_owner_name`) |
| agent_type | varchar(40) | not null (Coding, Frontend, Testing, Research, Documentation, Review, Planning, Other) |
| description | text | |
| owner_id | uuid | FK → users.id, not null |
| protocol | enum `agent_protocol` (MCP, REST) | |
| status | enum `agent_status` (connected, idle, disconnected) | default idle |
| permissions | text[] | subset of the seven memory tools |
| is_seed | boolean | |
| registered_at, last_active_at | timestamptz | |

### agent_projects
`agent_id` (FK, cascade) + `project_id` (FK, cascade), composite PK. An agent may only be attached to projects its owner belongs to (enforced in the service layer).

### memory_types
Lookup table that makes the importance rubric configurable.
| Column | Type | Notes |
|---|---|---|
| code | varchar(32) | PK — architecture, decision, procedure, research, bug_fix, preference |
| label | varchar(60) | |
| base_importance | float | 0–1, used by the importance scorer |
| description | text | |

### memories
| Column | Type | Constraints / notes |
|---|---|---|
| id | uuid | PK |
| code | varchar(16) | unique human reference `M-0001`, from sequence `memory_code_seq` |
| title | varchar(200) | not null |
| content | text | not null |
| content_hash | char(64) | SHA-256 of normalised title+content; indexed — exact-duplicate check |
| type_code | varchar(32) | FK → memory_types.code |
| type_source | enum `value_source` (provided, computed) | was the type given or inferred |
| scope | enum `memory_scope` (personal, shared) | |
| project_id | uuid | FK → projects.id, nullable; **CHECK** `scope <> 'shared' OR project_id IS NOT NULL` |
| owner_id | uuid | FK → users.id, not null |
| agent_id | uuid | FK → agents.id ON DELETE SET NULL, nullable |
| status | enum `lifecycle_status` (candidate, validated, active, updated, superseded, consolidated, decayed, deleted) | indexed |
| status_changed_at | timestamptz | |
| importance | float | effective importance, CHECK 0–1 |
| importance_computed | float | engine score, CHECK 0–1 |
| importance_source | enum value_source | |
| confidence | float | effective confidence, CHECK 0–1 |
| confidence_computed | float | engine score |
| confidence_provided | float | nullable — what the agent/user claimed |
| tags | text[] | GIN index |
| version | int | current version number |
| superseded_by_id | uuid | self FK, nullable |
| consolidated_into_id | uuid | self FK, nullable |
| access_count | int | denormalised count of `memory_access_log` rows (kept in sync by the retrieval service) |
| last_accessed_at | timestamptz | nullable |
| is_seed | boolean | |
| created_at, updated_at | timestamptz | indexed (updated_at) |

Indexes: `(project_id, status)`, `(owner_id, scope)`, `(status)`, `(updated_at)`, `(content_hash)`, GIN `(tags)`.

### memory_embeddings (pgvector)
| Column | Type | Notes |
|---|---|---|
| memory_id | uuid | PK, FK → memories.id ON DELETE CASCADE |
| embedding | vector(384) | L2-normalised |
| model_name | varchar(120) | e.g. `BAAI/bge-small-en-v1.5` |
| model_revision | varchar(64) | library/model revision string |
| dimensions | int | must equal the column dimension |
| content_hash | char(64) | hash the vector was computed from (stale-embedding detection) |
| created_at | timestamptz | |

Index: **HNSW** on `embedding vector_cosine_ops` (`m = 16, ef_construction = 64`).

### memory_versions
`id`, `memory_id` (FK cascade), `version` (int, unique with memory_id), `title`, `content`, `importance`, `confidence`, `tags`, `change_note`, `changed_by_user_id` (FK nullable), `changed_by_agent_id` (FK nullable), `created_at`. Version 1 is written at creation, so the full history is always reconstructible.

### memory_relationships
`id`, `source_id`, `target_id` (both FK cascade), `kind` enum `relationship_kind` (related, duplicate_of, supersedes, consolidated_into, conflicts_with), `score` float nullable, `created_at`. Unique `(source_id, target_id, kind)`.

### memory_conflicts
| Column | Type | Notes |
|---|---|---|
| id | uuid | PK |
| existing_memory_id | uuid | FK → memories |
| new_memory_id | uuid | FK → memories, nullable (null when the candidate was rejected) |
| candidate_title, candidate_content | text | snapshot of the candidate for rejected cases |
| similarity | float | |
| reason | text | why the engine believes they conflict |
| status | enum `conflict_status` (open, resolved_superseded, resolved_rejected, resolved_kept_both) | |
| resolution_note | text | |
| detected_at, resolved_at | timestamptz | |
| resolved_by_user_id | uuid | FK nullable |

### memory_feedback
`id`, `memory_id`, `user_id` (nullable), `agent_id` (nullable), `trace_code` (varchar, nullable), `signal` enum `feedback_signal` (useful, not_useful, outdated, incorrect), `comment`, `created_at`.

### memory_access_log
`id`, `memory_id` (FK cascade), `user_id` (FK), `agent_id` (FK nullable), `trace_code` (varchar(16)), `rank` (int), `final_score` (float), `accessed_at` (indexed with memory_id). Source of the access-frequency ranking factor and of every “retrieved N times” figure.

### memory_consolidations
`id`, `result_memory_id` (FK), `source_memory_ids` (uuid[]), `reason`, `created_by_user_id`, `created_at`.

### system_settings
`key` (varchar PK), `value` (jsonb), `updated_at`, `updated_by_user_id`. Holds `ranking.weights`, `engine.thresholds` (duplicate, conflict, confidence margin, recency half-life, decay retention). Defaults live in `app/config.py`; a row overrides them.

### Sequences
`memory_code_seq` (M-codes), `trace_code_seq` (TR-codes; trace bodies live in MongoDB but the number is allocated here so it is unique and gap-tolerant).

## 3. Entities considered and not created

| Entity | Reason |
|---|---|
| Session | Authentication is stateless JWT; agent sessions belong with MCP (Milestone 5). |
| Conversation | No conversation storage is in scope; AgentMemory stores distilled memories, not transcripts. |
| A PostgreSQL lifecycle-event table | Status, versions, conflicts and consolidations are already authoritative relational records; the narrative event stream is variable-shaped and lives in MongoDB `memory_events`. |

## 4. MongoDB collections

### retrieval_traces
```json
{
  "_id": "TR-10001",
  "uuid": "…",
  "query": "What database architecture was selected?",
  "user_id": "…", "agent_id": "…|null", "project_id": "…|null",
  "top_k": 5, "status": "success|partial|failed", "error": null,
  "weights": {"similarity": 0.45, "importance": 0.2, "recency": 0.15, "confidence": 0.12, "access": 0.08},
  "embedding_model": "BAAI/bge-small-en-v1.5",
  "indexed": 34, "blocked_by_access": 3,
  "stages": [{"key": "embed", "label": "Query embedding", "duration_ms": 18.2, "detail": "…"}],
  "candidates": [{"memory_id": "…", "code": "M-0142", "scores": {…}, "final_score": 0.89,
                   "baseline_rank": 1, "adaptive_rank": 1, "selected": true, "filtered_reason": null}],
  "latency_ms": 41.7, "created_at": ISODate, "is_seed": false
}
```
Indexes: `created_at` desc, `(agent_id, created_at)`, `(project_id, created_at)`, `user_id`.

### memory_events
```json
{
  "_id": ObjectId, "memory_id": "…|null", "memory_code": "M-0142|null",
  "kind": "created|validated|classified|scored|embedded|duplicate_detected|merged|conflict_detected|conflict_resolved|persisted|rejected|updated|superseded|consolidated|decayed|deleted|feedback",
  "from_status": "…", "to_status": "…", "actor": {"type": "user|agent|engine", "id": "…"},
  "project_id": "…|null", "summary": "…", "detail": "…", "decision": "…",
  "related_memory_id": "…", "similarity": 0.94, "data": {…}, "created_at": ISODate, "is_seed": false
}
```
Indexes: `created_at` desc, `(memory_id, created_at)`, `(project_id, created_at)`, `kind`.

No document duplicates authoritative state: traces reference memories by id/code; the memory row stays the source of truth.

## 5. Access-control model

A user **U** can read memory **M** when:

- `M.scope = personal` and `M.owner_id = U.id`, or
- `M.scope = shared` and U is a member of `M.project_id` (any role).

Writes: creating a shared memory requires role ≥ member; editing requires being the owner or project role ≥ maintainer; deleting requires owner or project owner/maintainer. Viewers are read-only.

When a search runs **as an agent A** (requested by user U), the effective scope is the intersection of U's access and A's access: A must be owned by U or attached to a project U belongs to; shared memories are limited to projects A is attached to; personal memories only when `A.owner_id = U.id = M.owner_id`. The filter is applied **inside the SQL query** that performs the vector search, never as a post-filter.

## 6. pgvector design

- Column `vector(384)` sized to the configured model (`EMBEDDING_DIMENSIONS`). Changing the model requires a migration and re-embedding; `memory_embeddings.model_name/dimensions` record what produced each vector.
- Vectors are L2-normalised, so cosine distance `<=>` gives `similarity = 1 − distance`.
- HNSW index (`vector_cosine_ops`, `m=16`, `ef_construction=64`); `hnsw.ef_search` set to 40 per query.
- Candidate query joins `memories` for access filtering and status, ordered by distance, limited to `retrieval.candidate_pool` (20).
