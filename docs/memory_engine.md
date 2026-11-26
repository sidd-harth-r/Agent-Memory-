# Memory Engine

> The agent proposes. AgentMemory governs the memory lifecycle.

The engine lives in `backend/app/engine/`. Decision logic is pure and unit-tested (`rules.py`, `ranking.py`, `text.py`); orchestration with the database, the model and MongoDB is in `ingestion.py`, `retrieval.py` and `lifecycle.py`.

| Module | Responsibility |
|---|---|
| `embeddings.py` | The only place that knows the model. Lazy-loads `BAAI/bge-small-en-v1.5` (384 dims), L2-normalises, adds the BGE query instruction to queries, hashes content |
| `rules.py` | Validation, classification, importance, confidence, duplicate verdict, conflict verdict, supersession rule |
| `ranking.py` | Adaptive ranking, vector-only baseline, evaluation metrics |
| `engine_settings.py` | Weights and thresholds: defaults in `app/config.py`, overrides in `system_settings` |
| `ingestion.py` | The ingestion pipeline and persistence decision |
| `retrieval.py` | Semantic search, access filtering in SQL, trace and access log |
| `lifecycle.py` | Versioned update, soft delete, feedback, consolidation, decay, conflict resolution |

## 1. Ingestion pipeline

`POST /api/v1/memories` with a candidate (`title`, `content`, optional `type`, `scope`, `projectId`, `agentId`, `tags`, `importance`, `confidence`, `supersedes`).

| Step | What happens | Outcome recorded |
|---|---|---|
| Authorisation | User may write to the project; the agent (if any) must be usable by the user, hold `memory_store`, and be attached to the project. Personal memories only through the user's own agents | 403/404 before any work |
| 1. Validation | Title ≥ 6 chars, content ≥ 20 chars and ≥ 3 meaningful words, **secret detection** (private keys, API keys, AWS/GitHub tokens, JWTs, `password=` assignments) | `rejected` with reasons |
| 2. Classification | Provided type is kept (`typeSource=provided`); otherwise a keyword classifier infers one (`computed`) | type + source |
| 3. Importance | `base_importance` of the type (table `memory_types`) + boost for critical/security/production words (≤ 0.15) − dampening for temporary/spike/for-now (≤ 0.25) + specificity (≤ 0.05) | `importance_computed`; a provided value becomes `importance` with `importance_source=provided` |
| 4. Confidence | 0.70 base + source adjustment by agent type + evidence markers (tests, file paths, “verified”) − hedging (“maybe”, “not sure”) + specificity | `confidence_computed`; `confidence_provided` stored separately; effective = provided capped at computed + 0.15 |
| 5. Embedding | `title + content` embedded, model name/revision/dimensions stored with the vector | `memory_embeddings` |
| 6. Duplicates | Exact: same content hash → **rejected**. Near: cosine ≥ 0.92 nominates, then **lexical containment ≥ 0.55 must confirm** and the candidate must add no new values → **merged** (tags unioned; corroboration from a different agent/user raises confidence by 0.03). High cosine but different wording → stored and linked as `related` | `duplicate_detected` event |
| 7. Conflicts | Explicit: the candidate names a memory in `supersedes`. Heuristic: cosine ≥ 0.72, subject overlap ≥ 0.18 and **different concrete values** on both sides (settings `x = n`, numbers with units, versions, product names), or one statement negates the other | `memory_conflicts` row |
| 8. Persistence decision | See below | `persisted` event |

**Decisions**

| Decision | When | Result |
|---|---|---|
| `stored` | No duplicate, no conflict | New memory, status `active` |
| `merged` | Confirmed near-duplicate | No new memory; existing one updated |
| `rejected` | Validation failure or exact duplicate | Nothing stored |
| `superseded` | Explicit `supersedes` and `new.confidence ≥ old.confidence − 0.05` | New memory `active`; old memory `superseded` (kept, excluded from adaptive retrieval), conflict resolved |
| `held_for_review` | Explicit supersession that fails the confidence rule → new memory `validated` (not retrievable) and conflict **open**. Heuristic conflict → both stay `active`, conflict **open** | Never silently overwritten |

Open conflicts are listed at `GET /memories/conflicts?status=open` and resolved by the existing memory's owner or a project maintainer with `supersede`, `reject_new` or `keep_both`.

## 2. Lifecycle

`candidate → validated → active → updated → superseded | consolidated | decayed | deleted`

| Operation | Rule |
|---|---|
| Update (`PATCH`) | New `memory_versions` row every time; re-embedded when text changes; `active → updated`. Superseded/consolidated/deleted memories cannot be edited |
| Delete | Soft: status `deleted`, excluded from retrieval, versions kept |
| Feedback | `useful +0.02`, `not_useful −0.02`, `incorrect −0.10` on computed confidence; `outdated` is recorded and flagged |
| Consolidate | ≥ 2 retrievable memories in the same project/scope → one new memory; sources become `consolidated` with `consolidated_into` |
| Decay | Only when importance ≤ 0.35 **and** not retrieved for 21 days **and** older than 21 days. Age alone never decays a memory; decayed memories are kept |

Every transition writes an event to MongoDB `memory_events`.

## 3. Retrieval and adaptive ranking

`POST /api/v1/memories/search` `{query, agentId?, projectId?, topK, weights?}`

1. **Query embedding** with the BGE query instruction.
2. **Vector search** — pgvector HNSW cosine (`ef_search = 40`, iterative scan) over memories in embedded states, top 20, similarity ≥ 0.50 (measured on the labelled set with bge-small: relevant p10 0.55, irrelevant median 0.52). The **access predicate is part of this SQL**: the user's projects ∩ the agent's projects for shared memories; personal memories only if the agent belongs to the user.
3. **Access accounting** — how many indexed memories were outside the scope (reported, never returned).
4. **Adaptive ranking** — superseded, consolidated and decayed candidates are filtered with a reason; the rest are scored:

   `FinalScore = w₁·Similarity + w₂·Importance + w₃·Recency + w₄·Confidence + w₅·AccessFrequency`

   | Factor | Normalisation |
   |---|---|
   | Similarity | cosine, 0–1 |
   | Importance, Confidence | stored 0–1 |
   | Recency | `0.5^(age_days / 21)` from `updated_at` |
   | Access frequency | `1 − e^(−n/10)` over retrieval count n (saturating; independent of the other candidates) |

   Weights (default 0.45 / 0.20 / 0.15 / 0.12 / 0.08) are normalised to sum to 1 and configurable via `PATCH /settings` or per request.
5. **Top-K** — selected memories get `memory_access_log` rows (which feed access frequency) and the trace is stored in MongoDB `retrieval_traces` with every candidate's factor scores, baseline rank, adaptive rank, filter reason, stage timings and latency.

**Vector-only baseline.** Every candidate also carries `baselineRank` — its position by similarity alone, including outdated memories. Setting all weight on similarity reproduces the baseline order (apart from lifecycle filtering); this is unit-tested.

## 4. Evaluation

`POST /api/v1/analytics/evaluation?k=3|5` runs the labelled queries in `backend/app/evaluation/labelled_queries.json` (relevance labels over the seeded scenario) with both orderings and reports Precision@K, Recall@K, MRR and how many outdated memories the baseline returned. This is an illustrative check on demo data, not a benchmark; advanced benchmark automation is out of scope.

## 5. Tests

`tests/test_m3_rules_ranking.py` (20 unit tests) and `tests/test_m3_engine.py` (17 integration tests with the real model, pgvector and MongoDB): pipeline steps, inferred classification, secret rejection, exact/near duplicate handling, paraphrase not merged, explicit supersession and retrieval exclusion, low-confidence supersession held for review and resolved, heuristic conflict flagged, ranking and traces, outsider and personal isolation, agent permissions, versioning, feedback, delete, consolidation, decay rule, configurable weights, persistence across restart.

## 6. Known limitations

- Classification, importance, confidence and the conflict heuristic are transparent rule-based models, not LLM judgements; they are tuned on the demo domain and can miss contradictions that share no concrete values.
- Duplicate and conflict search is limited to the 8 nearest memories in the same project (or the owner's personal space).
- Settings are global to the deployment (no per-project weights yet).
