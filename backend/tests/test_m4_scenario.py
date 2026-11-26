"""Milestone 4: the PRD §8.3 scenario end to end through the REST API, plus the response contract the frontend relies on.

Every step uses only HTTP calls the Memory Observatory makes. Field assertions mirror frontend/src/services/mappers.ts,
so a backend change that would break a page fails here first.
"""
from tests.conftest import API, register

MEMORY_FIELDS = {"id", "code", "title", "content", "type", "typeSource", "scope", "projectId", "ownerId", "agentId", "status", "statusChangedAt", "importance",
                 "importanceComputed", "importanceSource", "confidence", "confidenceComputed", "confidenceProvided", "tags", "version", "supersededBy", "supersedes",
                 "consolidatedInto", "related", "accessCount", "embeddingModel", "isSeed", "createdAt", "updatedAt"}
AGENT_FIELDS = {"id", "name", "agentType", "description", "ownerId", "projectIds", "status", "protocol", "permissions", "memoriesContributed", "retrievalCount", "registeredAt", "lastActiveAt"}
PROJECT_FIELDS = {"id", "name", "description", "ownerId", "members", "agentIds", "status", "createdAt", "lastActivityAt", "sharedMemoryCount", "personalMemoryCount", "retrievalCount"}
EVENT_FIELDS = {"id", "memoryCode", "kind", "from", "to", "actorType", "actorId", "at", "summary", "detail", "decision", "relatedMemoryCode", "similarity"}
CANDIDATE_FIELDS = {"code", "scores", "cosine", "finalScore", "baselineRank", "adaptiveRank", "selected", "filteredReason"}


def test_prd_collaboration_scenario_end_to_end(client):
    # 1. Developer A creates a project; 2. registers a Coding Agent
    a, b, c = register(client, "Ananya Rao"), register(client, "Daniel Kim"), register(client, "Priya Shah")
    project = client.post(f"{API}/projects", headers=a["headers"], json={"name": "AgentMemory Platform Development", "description": "Scenario"}).json()
    assert PROJECT_FIELDS <= set(project)
    pid = project["id"]
    for u in (b, c):
        assert client.post(f"{API}/projects/{pid}/members", headers=a["headers"], json={"userId": u["id"], "role": "member"}).status_code == 201
    tools = ["memory_store", "memory_search", "memory_get", "memory_update", "memory_feedback"]
    coding = client.post(f"{API}/agents", headers=a["headers"], json={"name": "Coding Agent", "agentType": "Coding", "permissions": tools, "projectIds": [pid]}).json()
    frontend = client.post(f"{API}/agents", headers=b["headers"], json={"name": "Frontend Agent", "agentType": "Frontend", "permissions": tools, "projectIds": [pid]}).json()
    testing = client.post(f"{API}/agents", headers=c["headers"], json={"name": "Testing Agent", "agentType": "Testing", "permissions": tools, "projectIds": [pid]}).json()
    assert AGENT_FIELDS <= set(coding)

    # 3–4. The Coding Agent submits the database architecture; AgentMemory validates and stores it
    arch = client.post(f"{API}/memories", headers=a["headers"], json={
        "title": "Vector index: pgvector IVFFlat with lists = 100", "type": "architecture", "scope": "shared", "projectId": pid, "agentId": coding["id"],
        "content": "Create an IVFFlat index on memory_embeddings.embedding with lists = 100. PostgreSQL 16 stores records and pgvector stores embeddings; MongoDB keeps traces.",
    }).json()
    assert arch["decision"] == "stored" and MEMORY_FIELDS <= set(arch["memory"])
    old_code = arch["memory"]["code"]

    # 5–8. Developer B (authorised member) searches through the Frontend Agent; the engine ranks and explains
    res = client.post(f"{API}/memories/search", headers=b["headers"], json={"query": "What database architecture was selected for this project?", "agentId": frontend["id"], "topK": 5}).json()
    top = next(x for x in res["candidates"] if x["adaptiveRank"] == 1)
    assert top["code"] == old_code and CANDIDATE_FIELDS <= set(top) and set(top["scores"]) == {"similarity", "importance", "recency", "confidence", "access"}
    assert res["traceCode"].startswith("TR-") and [s["key"] for s in res["stages"]] == ["embed", "vector", "access", "rank", "topk"]

    # 9. Developer C's Testing Agent stores a bug and its solution
    bug = client.post(f"{API}/memories", headers=c["headers"], json={
        "title": "Bug: JWT refresh rejected when agent clock skew exceeds 30 s", "scope": "shared", "projectId": pid, "agentId": testing["id"],
        "content": "Symptom: POST /auth/refresh returns 401 when the agent clock drifts more than 30 seconds. Fix: set leeway = 45 in auth/middleware.py. Verified by tests/auth/test_refresh_with_skew.py.",
    }).json()
    assert bug["decision"] == "stored" and bug["memory"]["type"] == "bug_fix"

    # 10. Another authorised agent retrieves the solution
    res = client.post(f"{API}/memories/search", headers=a["headers"], json={"query": "Why do agent token refreshes fail with 401?", "agentId": coding["id"], "topK": 3}).json()
    assert next(x for x in res["candidates"] if x["adaptiveRank"] == 1)["code"] == bug["memory"]["code"]

    # 11. An architecture update supersedes the previous memory
    upd = client.post(f"{API}/memories", headers=a["headers"], json={
        "title": "Vector index: pgvector HNSW with m = 16", "type": "architecture", "scope": "shared", "projectId": pid, "agentId": coding["id"], "supersedes": old_code,
        "content": "Replace IVFFlat with an HNSW index: m = 16, ef_construction = 64. No nightly rebuild is needed. Verified with the retrieval benchmark.",
    }).json()
    assert upd["decision"] == "superseded"
    new_code = upd["memory"]["code"]
    res = client.post(f"{API}/memories/search", headers=b["headers"], json={"query": "How should the pgvector index be configured?", "agentId": frontend["id"], "topK": 3}).json()
    cands = {x["code"]: x for x in res["candidates"]}
    assert cands[new_code]["adaptiveRank"] == 1
    assert cands[old_code]["filteredReason"] == f"Superseded by {new_code}" and not cands[old_code]["selected"]

    # 12. The Observatory reflects it: overview, analytics, traces, lifecycle, notifications, directory
    ov = client.get(f"{API}/dashboard/overview", headers=b["headers"], params={"project": pid}).json()
    assert ov["kpis"]["total"] == 3 and ov["kpis"]["superseded"] == 1 and ov["kpis"]["retrievals"] == 3
    assert {"propose", "persist", "query", "rank", "supersede", "active"} <= set(ov["stations"]) and ov["stations"]["supersede"] == 1
    assert EVENT_FIELDS <= set(ov["recent"][0])
    series = client.get(f"{API}/analytics", headers=b["headers"], params={"project": pid, "days": 7}).json()["series"]
    assert series[-1]["total"] == 3 and series[-1]["superseded"] == 1 and series[-1]["retrievals"] == 3
    traces = client.get(f"{API}/retrieval-traces", headers=b["headers"], params={"project": pid}).json()
    assert traces["total"] == 3 and {"id", "query", "agentId", "candidateCount", "selected", "latencyMs", "status", "at"} <= set(traces["items"][0])
    full = client.get(f"{API}/retrieval-traces/{traces['items'][0]['id']}", headers=b["headers"]).json()
    assert full["candidates"] and {"code", "scores", "final_score", "baseline_rank", "adaptive_rank", "selected"} <= set(full["candidates"][0])
    events = client.get(f"{API}/lifecycle/events", headers=b["headers"], params={"project": pid, "group": "conflicts"}).json()
    assert {e["kind"] for e in events["items"]} >= {"superseded", "conflict_detected"}
    one = client.get(f"{API}/lifecycle/events/{events['items'][0]['id']}", headers=b["headers"]).json()
    assert one["id"] == events["items"][0]["id"]
    notes = client.get(f"{API}/notifications", headers=b["headers"]).json()
    assert any(n["kind"] == "superseded" and n["memoryCode"] == old_code for n in notes)
    d = client.get(f"{API}/directory", headers=b["headers"]).json()
    assert {m["code"] for m in d["memories"]} == {old_code, bug["memory"]["code"], new_code}
    assert next(m for m in d["memories"] if m["code"] == old_code)["supersededBy"] == new_code
    assert {"agentId", "createdAt", "statusChangedAt", "accessCount", "version"} <= set(d["memories"][0])

    # Evaluation endpoint shape (Analytics page)
    ev = client.post(f"{API}/analytics/evaluation", headers=a["headers"], params={"k": 3}).json()
    assert {"k", "queries", "metrics", "outdatedBaseline", "perQuery"} <= set(ev)


def test_dashboard_metrics_reflect_database_records(client):
    a = register(client, "Solo Dev")
    pid = client.post(f"{API}/projects", headers=a["headers"], json={"name": "Counting"}).json()["id"]
    assert client.get(f"{API}/dashboard/overview", headers=a["headers"]).json()["kpis"]["total"] == 0
    for i, t in enumerate(["Alembic migrations run before the API starts", "Frontend talks to the API through Axios", "Traces are kept for thirty days"]):
        client.post(f"{API}/memories", headers=a["headers"], json={"title": t, "content": f"{t}. This is a recorded project fact number {i + 1} for the team.", "scope": "shared", "projectId": pid})
    k = client.get(f"{API}/dashboard/overview", headers=a["headers"]).json()["kpis"]
    assert k["total"] == 3 and k["active"] == 3 and k["projects"] == 1


def test_frontend_cannot_read_other_users_private_data(client):
    a, outsider = register(client, "Ananya Rao"), register(client, "Outsider Person")
    pid = client.post(f"{API}/projects", headers=a["headers"], json={"name": "Private"}).json()["id"]
    m = client.post(f"{API}/memories", headers=a["headers"], json={"title": "Private architecture decision", "content": "The private project keeps its data in PostgreSQL with pgvector embeddings.", "scope": "shared", "projectId": pid}).json()["memory"]
    for url in (f"/memories/{m['code']}", f"/memories/{m['code']}/history", f"/projects/{pid}", f"/projects/{pid}/memories"):
        assert client.get(f"{API}{url}", headers=outsider["headers"]).status_code == 404, url
    assert client.get(f"{API}/dashboard/overview", headers=outsider["headers"]).json()["kpis"]["total"] == 0
    assert client.get(f"{API}/lifecycle/events", headers=outsider["headers"]).json()["total"] == 0
    assert client.get(f"{API}/retrieval-traces", headers=outsider["headers"]).json()["total"] == 0
    assert client.get(f"{API}/dashboard/overview", headers=outsider["headers"], params={"project": pid}).status_code == 404
