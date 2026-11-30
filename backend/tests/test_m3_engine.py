"""Milestone 3 integration tests: ingestion, duplicates, conflicts, lifecycle, retrieval, access control, traces.

These use the real embedding model (BAAI/bge-small-en-v1.5), PostgreSQL + pgvector and MongoDB.
"""
import pytest

from app.database import session as dbs
from app.engine import embeddings
from tests.conftest import API, register

DB_ARCH = {
    "title": "Database architecture: PostgreSQL, pgvector and MongoDB",
    "content": "AgentMemory stores users, projects and memories in PostgreSQL 16. Embeddings live in the same instance through pgvector. "
               "Retrieval traces and memory events go to MongoDB because their shape differs per event.",
    "type": "architecture",
}
IVF = {"title": "Vector index: pgvector IVFFlat with lists = 100", "content": "Create an IVFFlat index on memory_embeddings.embedding with lists = 100 and rebuild it nightly at 02:00 UTC.", "type": "architecture"}
HNSW = {"title": "Vector index: pgvector HNSW with m = 16", "content": "Use an HNSW index on memory_embeddings.embedding with m = 16 and ef_construction = 64. No nightly rebuild is needed.", "type": "architecture"}
BUG = {
    "title": "Bug: JWT refresh rejected when agent clock skew exceeds 30 s",
    "content": "Symptom: POST /v1/auth/refresh returns 401 for agents whose clock drifts more than 30 seconds. Cause: PyJWT leeway is 0. "
               "Fix: set leeway = 45 in auth/middleware.py. Verified by tests/auth/test_refresh_with_skew.py.",
}


@pytest.fixture
def team(client):
    """Developer A (owner) with a Coding Agent, Developer B (member) with a Frontend Agent, Developer C (member) with a Testing Agent, and an outsider."""
    a, b, c, out = register(client, "Ananya Rao"), register(client, "Daniel Kim"), register(client, "Priya Shah"), register(client, "Outsider Person")
    pid = client.post(f"{API}/projects", headers=a["headers"], json={"name": "AgentMemory Platform Development"}).json()["id"]
    for u in (b, c):
        client.post(f"{API}/projects/{pid}/members", headers=a["headers"], json={"userId": u["id"], "role": "member"})
    all_tools = ["memory_store", "memory_search", "memory_get", "memory_update", "memory_feedback"]

    def agent(u, name, typ):
        r = client.post(f"{API}/agents", headers=u["headers"], json={"name": name, "agentType": typ, "permissions": all_tools, "projectIds": [pid]})
        assert r.status_code == 201, r.text
        return r.json()["id"]

    return {"pid": pid, "a": a, "b": b, "c": c, "out": out, "coding": agent(a, "Coding Agent", "Coding"), "frontend": agent(b, "Frontend Agent", "Frontend"), "testing": agent(c, "Testing Agent", "Testing")}


def store(client, user, pid, body, agent=None, **extra):
    r = client.post(f"{API}/memories", headers=user["headers"], json={**body, "projectId": pid, "scope": "shared", "agentId": agent, **extra})
    assert r.status_code in (200, 201), r.text
    return r.json()


def search(client, user, query, agent=None, **extra):
    r = client.post(f"{API}/memories/search", headers=user["headers"], json={"query": query, "agentId": agent, "topK": 5, **extra})
    assert r.status_code == 200, r.text
    return r.json()


def test_embedding_service_shape_and_semantics():
    v = embeddings.embed_passage("PostgreSQL with pgvector stores embeddings")
    assert len(v) == 384 and abs(sum(x * x for x in v) - 1) < 1e-3
    q = embeddings.embed_query("which database stores vectors?")
    unrelated = embeddings.embed_passage("The weekly team sync moved to Thursday afternoon")
    dot = lambda x, y: sum(a * b for a, b in zip(x, y))  # noqa: E731
    assert dot(q, v) > dot(q, unrelated)


def test_ingestion_stores_with_full_pipeline(client, team):
    r = store(client, team["a"], team["pid"], DB_ARCH, team["coding"])
    assert r["decision"] == "stored"
    assert [s["step"] for s in r["steps"]] == ["validation", "classification", "importance", "confidence", "embedding", "duplicate_check", "conflict_check", "persistence"]
    m = r["memory"]
    assert m["code"] == "M-0001" and m["status"] == "active" and m["embeddingModel"] == "BAAI/bge-small-en-v1.5"
    assert m["importanceSource"] == "computed" and 0 < m["importance"] <= 1 and m["confidenceProvided"] is None
    detail = client.get(f"{API}/memories/M-0001", headers=team["a"]["headers"]).json()
    assert detail["versions"][0]["version"] == 1


def test_classification_inferred_when_type_missing(client, team):
    r = store(client, team["c"], team["pid"], BUG, team["testing"])
    assert r["memory"]["type"] == "bug_fix" and r["memory"]["typeSource"] == "computed"


def test_secret_rejected_and_nothing_stored(client, team):
    r = store(client, team["a"], team["pid"], {"title": "Staging API key for embeddings", "content": "Use api_key=sk-live-abcdefghijklmnopqrstuvwx1234 for the staging embedding provider."})
    assert r["decision"] == "rejected" and r["memory"] is None
    assert client.get(f"{API}/memories", headers=team["a"]["headers"]).json()["total"] == 0


def test_exact_duplicate_rejected_and_near_duplicate_merged(client, team):
    first = store(client, team["a"], team["pid"], DB_ARCH, team["coding"])
    again = store(client, team["a"], team["pid"], DB_ARCH, team["coding"])
    assert again["decision"] == "rejected" and "Exact duplicate" in again["reason"]
    near = {**DB_ARCH, "content": DB_ARCH["content"] + " This was agreed by the team."}
    merged = store(client, team["b"], team["pid"], near, team["frontend"])
    assert merged["decision"] == "merged" and merged["relatedMemory"] == first["memory"]["code"]
    # merging from a different agent corroborates the memory
    assert merged["memory"]["confidenceComputed"] > first["memory"]["confidenceComputed"]
    assert client.get(f"{API}/memories", headers=team["a"]["headers"]).json()["total"] == 1


def test_paraphrase_not_merged(client, team):
    store(client, team["a"], team["pid"], DB_ARCH)
    para = store(client, team["b"], team["pid"], {"title": "Storage layers in the platform", "content": "Relational rows sit in Postgres, vectors in the pgvector extension, and event logs in Mongo collections.", "type": "architecture"})
    assert para["decision"] in ("stored", "held_for_review")
    assert client.get(f"{API}/memories", headers=team["a"]["headers"]).json()["total"] == 2


def test_explicit_supersession_and_retrieval_exclusion(client, team):
    old = store(client, team["a"], team["pid"], IVF, team["coding"])["memory"]
    new = store(client, team["a"], team["pid"], HNSW, team["coding"], supersedes=old["code"])
    assert new["decision"] == "superseded" and new["relatedMemory"] == old["code"]
    old_now = client.get(f"{API}/memories/{old['code']}", headers=team["a"]["headers"]).json()
    assert old_now["status"] == "superseded" and old_now["supersededBy"] == new["memory"]["code"]
    assert new["memory"]["supersedes"] == old["code"]
    res = search(client, team["b"], "How should the pgvector index be configured?", team["frontend"])
    by_code = {c["code"]: c for c in res["candidates"]}
    assert by_code[old["code"]]["filteredReason"] == f"Superseded by {new['memory']['code']}"  # baseline still sees it…
    assert by_code[old["code"]]["baselineRank"] >= 1 and not by_code[old["code"]]["selected"]  # …adaptive never returns it
    assert by_code[new["memory"]["code"]]["adaptiveRank"] == 1


def test_low_confidence_supersession_is_held_for_review(client, team):
    old = store(client, team["a"], team["pid"], IVF, team["coding"], confidence=0.95)["memory"]
    weak = store(client, team["b"], team["pid"], {**HNSW, "content": "Maybe use HNSW with m = 16? Not sure, I think it might be faster."}, team["frontend"], supersedes=old["code"])
    assert weak["decision"] == "held_for_review" and weak["memory"]["status"] == "validated"
    assert client.get(f"{API}/memories/{old['code']}", headers=team["a"]["headers"]).json()["status"] == "active"
    conflicts = client.get(f"{API}/memories/conflicts?status=open", headers=team["a"]["headers"]).json()
    assert len(conflicts) == 1 and conflicts[0]["existingMemory"] == old["code"]
    # owner resolves: supersede
    r = client.post(f"{API}/memories/conflicts/{conflicts[0]['id']}/resolve", headers=team["a"]["headers"], json={"action": "supersede", "note": "Benchmarked"})
    assert r.json()["status"] == "resolved_superseded"
    assert client.get(f"{API}/memories/{old['code']}", headers=team["a"]["headers"]).json()["status"] == "superseded"


def test_heuristic_conflict_is_flagged_not_overwritten(client, team):
    old = store(client, team["a"], team["pid"], IVF)["memory"]
    new = store(client, team["c"], team["pid"], {**HNSW, "title": "Vector index: pgvector HNSW (m = 16)"})
    assert new["decision"] == "held_for_review" and new["relatedMemory"] == old["code"]
    # both remain retrievable; nothing silently overwritten
    assert client.get(f"{API}/memories/{old['code']}", headers=team["a"]["headers"]).json()["status"] == "active"
    assert new["memory"]["status"] == "active"


def test_search_ranks_relevant_memory_first_and_records_trace(client, team):
    store(client, team["a"], team["pid"], DB_ARCH, team["coding"])
    store(client, team["c"], team["pid"], BUG, team["testing"])
    res = search(client, team["b"], "What database architecture was selected for this project?", team["frontend"])
    top = next(c for c in res["candidates"] if c["adaptiveRank"] == 1)
    assert top["code"] == "M-0001"
    assert set(top["scores"]) == {"similarity", "importance", "recency", "confidence", "access"}
    assert [s["key"] for s in res["stages"]] == ["embed", "vector", "access", "rank", "topk"]
    trace = client.get(f"{API}/retrieval-traces/{res['traceCode']}", headers=team["b"]["headers"]).json()
    assert trace["query"].startswith("What database") and trace["agentId"] == team["frontend"] and trace["candidates"]
    # access log feeds access frequency
    assert client.get(f"{API}/memories/M-0001", headers=team["a"]["headers"]).json()["accessCount"] == 1
    # bug fix retrievable by another authorised agent
    res2 = search(client, team["a"], "Why do agent token refreshes fail with 401?", team["coding"])
    assert next(c for c in res2["candidates"] if c["adaptiveRank"] == 1)["code"] == "M-0002"


def test_outsider_and_personal_isolation(client, team):
    store(client, team["a"], team["pid"], DB_ARCH)
    personal = client.post(f"{API}/memories", headers=team["a"]["headers"], json={"title": "Prefer reviewing migrations before stand-up", "content": "Personal routine: review open Alembic migration PRs every morning before the 11:00 stand-up.", "scope": "personal", "type": "preference"}).json()["memory"]
    # outsider: nothing
    assert client.get(f"{API}/memories", headers=team["out"]["headers"]).json()["total"] == 0
    assert search(client, team["out"], "database architecture")["candidates"] == []
    assert client.get(f"{API}/memories/M-0001", headers=team["out"]["headers"]).status_code == 404
    # project member B sees the shared memory but never A's personal one
    codes_b = {m["code"] for m in client.get(f"{API}/memories", headers=team["b"]["headers"]).json()["items"]}
    assert codes_b == {"M-0001"}
    assert client.get(f"{API}/memories/{personal['code']}", headers=team["b"]["headers"]).status_code == 404
    res = search(client, team["b"], "review migrations before stand-up routine")
    assert personal["code"] not in {c["code"] for c in res["candidates"]}
    # A searching through B's Frontend Agent does not see A's personal memories either (agent owner differs)
    res = search(client, team["a"], "review migrations before stand-up routine", team["frontend"])
    assert personal["code"] not in {c["code"] for c in res["candidates"]}
    res = search(client, team["a"], "review migrations before stand-up routine")
    assert personal["code"] in {c["code"] for c in res["candidates"]}


def test_agent_permissions_enforced(client, team):
    limited = client.post(f"{API}/agents", headers=team["a"]["headers"], json={"name": "Reader", "agentType": "Review", "permissions": ["memory_search"], "projectIds": [team["pid"]]}).json()["id"]
    r = client.post(f"{API}/memories", headers=team["a"]["headers"], json={**DB_ARCH, "projectId": team["pid"], "scope": "shared", "agentId": limited})
    assert r.status_code == 403


def test_update_versioning_delete_and_feedback(client, team):
    m = store(client, team["c"], team["pid"], BUG, team["testing"])["memory"]
    r = client.patch(f"{API}/memories/{m['code']}", headers=team["c"]["headers"], json={"content": BUG["content"] + " Also run NTP on agent hosts.", "note": "Added NTP guidance"})
    assert r.status_code == 200 and r.json()["version"] == 2 and r.json()["status"] == "updated"
    assert [v["changeNote"] for v in r.json()["versions"]] == ["Initial version", "Added NTP guidance"]
    # B (member, not owner/maintainer) cannot edit C's memory
    assert client.patch(f"{API}/memories/{m['code']}", headers=team["b"]["headers"], json={"title": "Hijacked title here"}).status_code == 403
    before = r.json()["confidence"]
    fb = client.post(f"{API}/memories/{m['code']}/feedback", headers=team["b"]["headers"], json={"signal": "incorrect"}).json()
    assert fb["confidence"] < before
    hist = client.get(f"{API}/memories/{m['code']}/history", headers=team["c"]["headers"]).json()
    assert {"created", "persisted", "updated", "feedback"} <= {e["kind"] for e in hist}
    assert client.delete(f"{API}/memories/{m['code']}", headers=team["c"]["headers"]).status_code == 204
    assert client.get(f"{API}/memories/{m['code']}", headers=team["c"]["headers"]).json()["status"] == "deleted"
    assert m["code"] not in {c["code"] for c in search(client, team["c"], "JWT refresh 401 clock skew")["candidates"] if c["selected"]}


def test_consolidation(client, team):
    m1 = store(client, team["c"], team["pid"], {"title": "Bug: embedding worker OOM on batches above 256", "content": "The embedding worker ran out of memory on batches over 256 memories. Lower the batch size to 128."})["memory"]
    m2 = store(client, team["c"], team["pid"], {"title": "Bug: embedding worker crashes on empty content", "content": "The worker raised IndexError on memories with empty content. Validate content length before batching."})["memory"]
    r = client.post(f"{API}/memories/consolidate", headers=team["c"]["headers"], json={"sourceIds": [m1["code"], m2["code"]], "title": "Embedding worker: batching limits and validation", "content": "Batch at most 128 memories and reject empty content before batching.", "reason": "Same component"})
    assert r.status_code == 201
    new = r.json()["code"]
    for code in (m1["code"], m2["code"]):
        d = client.get(f"{API}/memories/{code}", headers=team["c"]["headers"]).json()
        assert d["status"] == "consolidated" and d["consolidatedInto"] == new


def test_decay_never_by_age_alone(client, team):
    from datetime import timedelta

    from app.models import Memory
    from app.models.entities import utcnow

    low = store(client, team["a"], team["pid"], {"title": "Use port 8001 for the MCP spike", "content": "Temporary for now: run the MCP server on port 8001 while testing the SSE transport spike.", "type": "procedure", "importance": 0.25})["memory"]
    important = store(client, team["a"], team["pid"], DB_ARCH)["memory"]
    db = dbs.SessionLocal()
    for code in (low["code"], important["code"]):
        mm = db.query(Memory).filter_by(code=code).one()
        mm.created_at = mm.updated_at = utcnow() - timedelta(days=60)
    db.commit()
    db.close()
    preview = client.post(f"{API}/memories/decay?dryRun=true", headers=team["a"]["headers"]).json()
    assert [m["code"] for m in preview["memories"]] == [low["code"]]  # old but important is NOT decayed
    client.post(f"{API}/memories/decay?dryRun=false", headers=team["a"]["headers"])
    assert client.get(f"{API}/memories/{low['code']}", headers=team["a"]["headers"]).json()["status"] == "decayed"
    assert client.get(f"{API}/memories/{important['code']}", headers=team["a"]["headers"]).json()["status"] == "active"


def test_weights_are_configurable_and_change_ranking(client, team):
    store(client, team["a"], team["pid"], DB_ARCH)
    s = client.patch(f"{API}/settings", headers=team["a"]["headers"], json={"weights": {"similarity": 1, "importance": 0, "recency": 0, "confidence": 0, "access": 0}}).json()
    assert s["weights"]["similarity"] == 1
    res = search(client, team["a"], "database architecture")
    assert all(c["adaptiveRank"] == c["baselineRank"] for c in res["candidates"] if not c["filteredReason"])


def test_data_persists_across_app_restart(client, team):
    store(client, team["a"], team["pid"], DB_ARCH)
    from fastapi.testclient import TestClient

    from app.main import create_app

    dbs.configure(str(dbs.get_engine().url.render_as_string(hide_password=False)))  # fresh engine + pool, as after a restart
    with TestClient(create_app()) as fresh:
        r = fresh.get(f"{API}/memories/M-0001", headers=team["a"]["headers"])
        assert r.status_code == 200 and r.json()["title"] == DB_ARCH["title"]


def test_search_filters_by_memory_types(client, team):
    arch = store(client, team["a"], team["pid"], DB_ARCH, team["coding"])["memory"]
    bug = store(client, team["c"], team["pid"], BUG, team["testing"])["memory"]
    res = search(client, team["b"], "PostgreSQL pgvector JWT", team["frontend"], projectId=team["pid"], memoryTypes=["bug_fix"])
    codes = {c["code"] for c in res["candidates"]}
    assert bug["code"] in codes
    assert arch["code"] not in codes
