# Demo Script — AgentMemory (Milestones 1–4)

About 12 minutes. Every input below was run against the live API on 2026-11-13 and gives the stated result on freshly seeded data.

## 0. Before the mentor arrives

```powershell
# 1. Docker Desktop running, PostgreSQL container up (port 5433). MongoDB service running.
# 2. Fresh demo data (resets everything you typed in earlier rehearsals):
cd "d:\5th sem\dummy\backend"
.venv\Scripts\python -m app.seed.run --reset
# 3. API (leave this terminal open; wait for "Application startup complete"):
.venv\Scripts\python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
# 4. Frontend, in a second terminal:
cd "d:\5th sem\dummy\frontend"
npm run dev
```

Open http://localhost:5173. Password for every account: `agentmemory-demo`.

| Account | Role in the story | Sees |
|---|---|---|
| `ananya@agentmemory.dev` | Backend lead, Platform project owner | Platform + Docs projects |
| `marcus@agentmemory.dev` | Researcher, Research project only | Research project only |

One-line pitch: *"Agents propose memories; AgentMemory decides what is stored, merged, rejected or replaced, and makes sure agents retrieve current facts, not outdated ones."*

---

## 1. Cover page → sign in (1 min)
- Let the cover animation play; it explains the pipeline: propose → validate → embed → deduplicate → store → retrieve.
- Click **Sign in** → `ananya@agentmemory.dev` / `agentmemory-demo`.

## 2. Overview (1 min)
- **Service map**: each line is one engine step; numbers are recorded events.
- KPIs: **38 memories**, 2 **superseded** (kept for history, never retrieved).
- Say: *"All of this is seeded demonstration data, but it was created by running every memory through the real engine."* (The page shows a "Seeded demo data" badge.)

## 3. The key moment: Semantic Search (3 min)

Go to **Semantic Search**, switch the mode to **Compare with vector baseline**.

**Query 1:** `Which embedding model does the project use?`

| | #1 result |
|---|---|
| Plain vector search (baseline) | **M-0095** "Embedding model: all-MiniLM-L6-v2" — *outdated* |
| AgentMemory | **M-0143** "Embedding model: BAAI/bge-small-en-v1.5" — *current* |

Say: *"The old decision is actually closer in vector similarity (0.76 vs 0.72), so a normal vector database gives the agent the wrong answer. AgentMemory knows M-0095 was superseded by M-0143 and filters it out."* Point to the filtered reason "Superseded by M-0143" and the trace stages (embed → vector search → access control → ranking → top-K, ~100 ms).

**Query 2:** `Which vector index should I use for pgvector?`
- Baseline #1: **M-0087** IVFFlat (superseded). AgentMemory #1: **M-0142** HNSW. Same lesson, second example.

Click **M-0143** to open it: show importance, confidence, provenance (Ananya, Coding Agent) and that it supersedes M-0095.

## 4. Governance: propose memories (4 min)

**Memories → Propose memory.** Project: *AgentMemory Platform Development*, Agent: *Coding Agent*, Scope: *Shared*. Leave type, importance and confidence empty (the engine computes them).

| # | Title | Content | Result to point at |
|---|---|---|---|
| a | `Staging database credentials` | `Connect to staging with password=Hunter2Staging! and api_key=sk-live-9f8a7b6c5d4e3f2a1b0c.` | **Rejected**: "Content appears to contain an API key; secrets are never stored as memories." Nothing written to the DB. |
| b | `Embedding model is bge-small-en-v1.5` | `Switch the embedding model from all-MiniLM-L6-v2 to BAAI/bge-small-en-v1.5. It keeps 384 dimensions, so the pgvector column is unchanged.` | **Merged** into M-0143: "Duplicate of M-0143 (cosine 0.95 and 100% word overlap)". No second copy; M-0143 gains corroboration. |
| c | `Retrieval latency budget: p95 under 300 ms` | `End-to-end memory_search must stay below 300 ms at p95 for top_k up to 10, including query embedding.` | **Held for review**: "Possible conflict with M-0141" (which says 150 ms). Both kept; nothing overwritten. |
| d | `Bug: search returns 500 when top_k is 0` | `Symptom: POST /memories/search returns 500 when top_k = 0. Cause: the ranking step slices an empty list. Fix: validate top_k >= 1 in SearchRequest. Verified by tests/test_search_validation.py.` | **Stored** with a new code, classified as a bug fix, scores computed by the engine. |

After (c), open **Memory Lifecycle → Open conflicts**: the 300 ms vs 150 ms conflict is waiting. Click **Reject new** to show a human stays in control (the 150 ms budget stands).

## 5. Access isolation (1.5 min)
- Top right → **Sign out** → sign in as `marcus@agentmemory.dev`.
- Memories page shows only the Research project.
- Search `Which vector index should I use for pgvector?` → the HNSW decision does **not** appear. The trace says the platform memories were excluded **in SQL**, inside the vector query, not hidden by the UI.

## 6. Evidence (1.5 min)
- Sign back in as Ananya → **Analytics**: the evaluation panel runs automatically (K = 3).
- Expected: MRR **0.867 → 0.967**, outdated memories in top 3: **6 → 0**, no query worse.
- Say honestly: *"15 labelled queries over our seeded data: a sanity check of the mechanism, not a benchmark. The first measurement was actually worse than the baseline; we found why (cosine scores from bge-small sit in a narrow band) and fixed the normalisation without changing labels or weights."*
- Optional: show the terminal running `.venv\Scripts\python -m pytest` → **64 passed**.

## If asked "what's next?"
Milestone 5 (not started): MCP server and tools for real agents, external agent framework integrations, benchmark automation, Docker deployment. Do not demo these as working.

## If something breaks

| Symptom | Fix |
|---|---|
| Sign-in "failed" | API terminal not running, or still starting (wait for "Application startup complete") |
| Pages show errors about events/traces | MongoDB service stopped: `net start MongoDB` in an admin terminal |
| Results differ from this script | You proposed memories while rehearsing: re-run the seed with `--reset` and restart nothing else |
