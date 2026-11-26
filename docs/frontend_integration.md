# Frontend Integration (Milestone 4)

The Memory Observatory UI was preserved. Pages, layout, design system, animations and navigation are unchanged. What changed is where data comes from: every page now reads from and writes to the FastAPI backend. The in-browser mock store, the generated dataset and the browser-side ranking simulation were removed.

## API layer (`frontend/src/services/`)

| Module | Role |
|---|---|
| `api.ts` | Axios instance (`VITE_API_BASE_URL`, default `http://127.0.0.1:8000/api/v1`), Bearer token, normalised `ApiError`, 401 → sign-out, a change bus (`dataChanged`) that makes pages refetch after any mutation |
| `mappers.ts` | Backend JSON → UI types. Memories are keyed by **code** (`M-0142`) in the UI; the UUID is kept as `uuid` |
| `authService.ts` | login, register, me, profile, engine settings |
| `memoryService.ts` | list/get/create(ingest)/update/delete/history/feedback/conflicts |
| `directoryService.ts` | users, projects (+ members), agents (+ registration), `/directory` |
| `searchService.ts` | `/memories/search`; `rerank()` re-weights the engine's own factor scores locally for live slider previews |
| `observabilityService.ts` | traces, events, analytics series, evaluation, health, notifications |
| `overviewService.ts` | `/dashboard/overview` |

`context/AppContext.tsx` holds the session (`authStatus`, `user`), the directory (refetched on every data change), the project selector and the server-side ranking weights. `hooks/useDirectory.ts` exposes synchronous id → name lookups from that directory.

## Authentication

- New route `/login` (sign in, register, and in development builds the seeded demo accounts for Developers A, B and C).
- Dashboard routes are wrapped in `RequireAuth`; anonymous visitors are redirected to `/login?next=…`.
- The cover page `/` stays public. Signed out, its timetable shows the generic pipeline and the ranking panel asks you to sign in. Signed in, both show real data (the cover's search runs with `recordTrace: false`).

## Page mapping

| Page | Endpoints |
|---|---|
| Overview | `/dashboard/overview`, `/analytics`, `/system/health` |
| Memories | `/memories` (filters, sort, pagination), `/memories/{code}`, `/memories/{code}/history`, POST/PATCH/DELETE, `/feedback` |
| Semantic Search | `/memories/search` (as yourself or an agent, project scope, top-K), live re-ranking with Settings weights |
| Projects | `/projects`, POST `/projects`, `/projects/{id}/members` add/remove, `/memories?project=`, `/retrieval-traces?project=`, `/lifecycle/events?project=` |
| AI Agents | `/agents`, POST `/agents` (new Register agent dialog), `/retrieval-traces?agent=`, `/lifecycle/events` |
| Retrieval Traces | `/retrieval-traces` (server-side filters and pagination), `/retrieval-traces/{code}` |
| Memory Lifecycle | `/lifecycle/events` (server-side category + pagination), `/lifecycle/events/{id}`, `/memories/conflicts` + resolve (new Open conflicts panel), `/memories/{code}` for version chains |
| Analytics | `/analytics`, `/dashboard/overview` (distributions), `/analytics/evaluation` |
| Settings | `/users/me`, `/settings` (weights and thresholds persisted on the server), read-only embedding config, `/system/health` |

## Behaviour changes worth knowing

- **Propose memory** shows the engine's decision. Rejections show the reason and the pipeline steps; importance and confidence are engine-computed unless you opt to provide them.
- **Status labels** show what the backend records: agent status is the value stored on the agent; health indicators are live checks; the MCP server shows "Not implemented" (Milestone 5).
- **Seeded records.** The scenario data was created by `python -m app.seed.run` through the real engine and is flagged `isSeed`; the badge reads "Seeded demo data". Anything you create is persisted.
- **Removed features.** "Reset demo data" is gone (re-run the seed script instead), as are the settings toggles that had no backend behaviour.

## Removed files

`src/data/mockData.ts`, `src/data/generate.ts`, `src/data/clock.ts`, `src/services/store.ts`, `src/utils/random.ts`, and the similarity/ranking simulation in `src/utils/ranking.ts` (display helpers remain).
