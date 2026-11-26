# API Documentation

Base URL `http://127.0.0.1:8000/api/v1`. Interactive OpenAPI docs: `http://127.0.0.1:8000/docs`.

- JSON bodies and responses use **camelCase**.
- Authenticated endpoints need `Authorization: Bearer <accessToken>` from `/auth/login` or `/auth/register`.
- Memories can be addressed by UUID **or** code (`M-0142`); traces by code (`TR-10326`).
- Errors: `{"error": {"code": "...", "message": "...", "details": ...}}` with codes `validation_error` (422), `unauthorized` (401), `forbidden` (403), `not_found` (404), `conflict` (409), `unprocessable` (422), `internal_error` (500). Resources the caller may not see return **404**, never 403, so their existence is not disclosed.
- List endpoints take `page` (≥ 1) and `pageSize` (1–200) and return `{items, total, page, pageSize}`.

## Authentication and users

| Method | Path | Body / query | Response |
|---|---|---|---|
| POST | `/auth/register` | `{email, password (8–128), displayName, roleTitle?}` | 201 `{accessToken, tokenType, expiresIn, user}` · 409 duplicate email |
| POST | `/auth/login` | `{email, password}` | 200 token · 401 wrong credentials |
| GET | `/auth/me` | — | `User` |
| GET / PATCH | `/users/me` | `{displayName?, roleTitle?}` | `User` |
| GET | `/users` | — | all active users (for adding project members) |
| GET | `/directory` | — | `{users, agents, projects, memories}` the caller may see (names and the memory index for rendering) |

`User`: `id, email, displayName, roleTitle, initials, isSeed, createdAt` — never a password hash.

## Projects

| Method | Path | Notes |
|---|---|---|
| GET | `/projects` | Projects the caller belongs to |
| POST | `/projects` | `{name, description, members:[{userId, role}], agentIds}` — creator becomes owner. 409 on duplicate name |
| GET | `/projects/{id}` | Members only |
| PATCH | `/projects/{id}` | `{name?, description?, status?}` — owner/maintainer |
| POST | `/projects/{id}/members` | `{userId, role: maintainer\|member\|viewer}` — owner/maintainer |
| DELETE | `/projects/{id}/members/{userId}` | 204 — the owner cannot be removed |
| GET | `/projects/{id}/memories` | Shared memories + the caller's personal ones in the project (paged) |
| GET | `/projects/{id}/agents` | Attached agents |

`Project`: `id, name, description, ownerId, status, members[{userId, role, addedAt}], agentIds, sharedMemoryCount, personalMemoryCount, retrievalCount, isSeed, createdAt, lastActivityAt`.

## Agents

| Method | Path | Notes |
|---|---|---|
| GET | `/agents` | Agents the caller owns or that are attached to the caller's projects |
| POST | `/agents` | `{name, agentType, description, protocol: REST\|MCP, permissions[], projectIds[]}` — permissions ⊆ the seven memory tools; projects need write access |
| GET | `/agents/{id}` | |
| PATCH | `/agents/{id}` | owner only: `{name?, description?, status?, permissions?, projectIds?}` |

`Agent`: `id, name, agentType, description, ownerId, projectIds, status, protocol, permissions, memoriesContributed, retrievalCount, isSeed, registeredAt, lastActiveAt`.

## Memories

| Method | Path | Notes |
|---|---|---|
| GET | `/memories` | Filters: `search, type[] , status[], project (all\|personal\|uuid), scope (all\|personal\|shared), minImportance, minConfidence`; sort `sortBy (updatedAt\|importance\|confidence\|createdAt\|accessCount)`, `sortDir` |
| POST | `/memories` | Candidate → **IngestionResult**. 201 for stored/superseded/held_for_review, 200 for merged/rejected |
| GET | `/memories/{ref}` | `MemoryDetail` = Memory + `versions[]` + `accessHistory[]` |
| PATCH | `/memories/{ref}` | `{title?, content?, type?, tags?, importance?, confidence?, note}` → new version, re-embedded if text changed |
| DELETE | `/memories/{ref}` | 204, soft delete |
| GET | `/memories/{ref}/history` | Lifecycle events involving the memory |
| POST | `/memories/{ref}/feedback` | `{signal: useful\|not_useful\|outdated\|incorrect, comment?, agentId?, traceCode?}` |
| POST | `/memories/consolidate` | `{sourceIds[≥2], title, content, reason}` → new Memory |
| POST | `/memories/decay?dryRun=true\|false` | Memories eligible for decay in projects the caller manages |
| GET | `/memories/conflicts?status=open` | Conflicts on visible memories |
| POST | `/memories/conflicts/{id}/resolve` | `{action: supersede\|reject_new\|keep_both, note}` — owner of the existing memory or project maintainer |

**MemoryCreate**: `title, content, type?, scope (shared default), projectId?, agentId?, tags[], importance?, confidence?, supersedes?` — omitted importance/confidence are computed by the engine.

**IngestionResult**: `decision (stored|merged|rejected|superseded|held_for_review), reason, memory?, relatedMemory?, similarity?, conflictId?, steps[{step, outcome, detail, durationMs}]`.

**Memory**: `id (uuid), code, title, content, type, typeSource, scope, projectId, ownerId, agentId, status, statusChangedAt, importance, importanceComputed, importanceSource, confidence, confidenceComputed, confidenceProvided, tags, version, supersededBy, supersedes, consolidatedInto, related[], accessCount, lastAccessedAt, embeddingModel, isSeed, createdAt, updatedAt`.

## Search

`POST /memories/search` `{query (2–500), agentId?, projectId?, topK (1–20), weights?, recordTrace (default true)}` →

```json
{
  "traceCode": "TR-10260", "query": "...", "indexed": 34, "blockedByAccess": 5, "latencyMs": 41.2,
  "embeddingModel": "BAAI/bge-small-en-v1.5",
  "weights": {"similarity": 0.45, "importance": 0.2, "recency": 0.15, "confidence": 0.12, "access": 0.08},
  "stages": [{"key": "embed", "label": "Query embedding", "durationMs": 18.1, "detail": "..."}],
  "candidates": [{"memoryId": "uuid", "code": "M-0142", "scores": {"similarity": 1.0, "importance": 0.9, "recency": 0.97, "confidence": 0.9, "access": 0.1},
                   "cosine": 0.83, "finalScore": 0.91, "baselineRank": 1, "adaptiveRank": 1, "selected": true, "filteredReason": null}]
}
```

`scores.similarity` is min-max normalised over the candidate set; `cosine` is the raw value the baseline ranks by. Filtered (superseded/consolidated/decayed) candidates come last with `adaptiveRank: 0` and a `filteredReason`.

## Observatory

| Method | Path | Notes |
|---|---|---|
| GET | `/dashboard/overview?project=all\|uuid` | KPIs, service-map station counts, type/status distributions, importance/confidence bins, recent events, agents, projects |
| GET | `/analytics?project=&days=` | Daily series: total, active, created, superseded, retrievals, latencyP50/P95, baselineLatency, duplicates, conflicts, consolidations, proposals, merged |
| POST | `/analytics/evaluation?k=` | Body: optional weights. Baseline vs adaptive Precision@K, Recall@K, MRR on labelled queries |
| GET | `/retrieval-traces?project=&agent=&status=&search=` | Paged list + `latencyP50`, `degraded` |
| GET | `/retrieval-traces/{code}` | Full trace with candidates and stages |
| GET | `/lifecycle/events?project=&group=notable\|all\|duplicates\|conflicts\|consolidation\|decay\|versions` | Paged events |
| GET | `/lifecycle/events/{id}` | One event |
| GET | `/notifications` | Recent supersessions, conflicts, consolidations, decays |
| GET / PATCH | `/settings` | `{weights, thresholds, embeddingModel, embeddingDimensions, candidatePool}`; PATCH `{weights?, thresholds?}` |
| GET | `/system/health` | Live PostgreSQL, pgvector, MongoDB, embedding-model checks; MCP reported as `not_implemented` |
