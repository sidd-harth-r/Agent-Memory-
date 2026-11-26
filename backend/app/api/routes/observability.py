"""Memory Observatory read models: overview, analytics, traces, lifecycle events, notifications, evaluation.

Everything is scoped to what the signed-in user may see: their projects' shared memories, their personal memories,
traces they ran or that ran in their projects.
"""
from __future__ import annotations

import json
import statistics
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Literal

from bson import ObjectId
from fastapi import APIRouter, Query
from sqlalchemy import select

from app.api.deps import DB, CurrentUser, PagingDep
from app.core.errors import NotFound
from app.engine import retrieval
from app.engine.ranking import precision_at_k, recall_at_k, reciprocal_rank
from app.models import Agent, LifecycleStatus, Memory, MemoryScope, Project
from app.models.entities import RETRIEVABLE_STATUSES
from app.schemas.api import SearchRequest, Weights
from app.services import access
from app.services.events import mongo
from app.services.serializers import agent_out, project_out

router = APIRouter(tags=["observability"])

TERMINAL = {LifecycleStatus.superseded, LifecycleStatus.consolidated, LifecycleStatus.decayed, LifecycleStatus.deleted, LifecycleStatus.updated}


def _iso(d: datetime | None) -> str | None:
    if d is None:
        return None
    if d.tzinfo is None:
        d = d.replace(tzinfo=timezone.utc)
    return d.isoformat()


def event_out(d: dict) -> dict:
    return {
        "id": str(d["_id"]), "memoryId": d.get("memory_id"), "memoryCode": d.get("memory_code"), "kind": d["kind"],
        "from": d.get("from_status"), "to": d.get("to_status"), "actorType": d.get("actor", {}).get("type"), "actorId": d.get("actor", {}).get("id"),
        "at": _iso(d["created_at"]), "summary": d.get("summary", ""), "detail": d.get("detail") or None, "decision": d.get("decision") or None,
        "relatedMemoryId": d.get("related_memory_id"), "relatedMemoryCode": d.get("related_memory_code"), "similarity": d.get("similarity"),
        "projectId": d.get("project_id"), "isSeed": d.get("is_seed", False),
    }


def trace_out(d: dict, full: bool = True) -> dict:
    out = {
        "id": d["_id"], "query": d["query"], "userId": d.get("user_id"), "agentId": d.get("agent_id"), "projectId": d.get("project_id"),
        "at": _iso(d["created_at"]), "status": d.get("status", "success"), "topK": d.get("top_k", 5), "latencyMs": d.get("latency_ms", 0),
        "embeddingModel": d.get("embedding_model"), "error": d.get("error"), "isSeed": d.get("is_seed", False),
        "indexed": d.get("indexed", 0), "blockedByAccess": d.get("blocked_by_access", 0), "weights": d.get("weights"),
        "candidateCount": len(d.get("candidates", [])),
        "selected": [c["code"] for c in d.get("candidates", []) if c.get("selected")],
    }
    if full:
        out["candidates"] = d.get("candidates", [])
        out["stages"] = [{"key": s["key"], "label": s["label"], "durationMs": s["duration_ms"], "detail": s["detail"]} for s in d.get("stages", [])]
    return out


def _scope(db, user, project: str):
    pids = access.member_project_ids(db, user.id)
    if project not in ("all", "", None):
        pid = uuid.UUID(project)
        access.require_project(db, user, pid)
        return pids, [pid]
    return pids, pids


def _event_filter(db, user, project_ids: list[uuid.UUID]) -> dict:
    personal = [str(i) for i in db.scalars(select(Memory.id).where(Memory.scope == MemoryScope.personal, Memory.owner_id == user.id))]
    return {"$or": [{"project_id": {"$in": [str(p) for p in project_ids]}}, {"memory_id": {"$in": personal}}, {"project_id": None, "actor.id": str(user.id)}]}


def _trace_filter(user, project_ids: list[uuid.UUID]) -> dict:
    return {"$or": [{"user_id": str(user.id)}, {"project_id": {"$in": [str(p) for p in project_ids]}}]}


# ─── Traces ──────────────────────────────────────────────────────────────────
@router.get("/retrieval-traces")
def list_traces(user: CurrentUser, db: DB, paging: PagingDep, project: str = "all", agent: str | None = None, status: str | None = None, search: str | None = None):
    _, pids = _scope(db, user, project)
    f = _trace_filter(user, pids) if project == "all" else {"project_id": {"$in": [str(p) for p in pids]}}
    if agent:
        f = {"$and": [f, {"agent_id": agent}]}
    if status:
        f = {"$and": [f, {"status": status}]}
    if search:
        f = {"$and": [f, {"$or": [{"query": {"$regex": search, "$options": "i"}}, {"_id": {"$regex": search, "$options": "i"}}]}]}
    coll = mongo().retrieval_traces
    total = coll.count_documents(f)
    docs = coll.find(f, {"candidates": 1, "query": 1, "user_id": 1, "agent_id": 1, "project_id": 1, "created_at": 1, "status": 1, "top_k": 1, "latency_ms": 1, "is_seed": 1, "embedding_model": 1}) \
        .sort("created_at", -1).skip(paging.offset).limit(paging.page_size)
    lat = [d["latency_ms"] for d in coll.find(f, {"latency_ms": 1, "status": 1}) if d.get("status") != "failed"]
    return {"items": [trace_out(d, full=False) for d in docs], "total": total, "page": paging.page, "pageSize": paging.page_size,
            "latencyP50": statistics.median(lat) if lat else 0, "degraded": coll.count_documents({"$and": [f, {"status": {"$ne": "success"}}]})}


@router.get("/retrieval-traces/{code}")
def get_trace(code: str, user: CurrentUser, db: DB):
    pids = access.member_project_ids(db, user.id)
    d = mongo().retrieval_traces.find_one({"$and": [{"_id": code.upper()}, _trace_filter(user, pids)]})
    if d is None:
        raise NotFound("Trace not found.")
    return trace_out(d)


# ─── Lifecycle events ────────────────────────────────────────────────────────
EVENT_GROUPS = {
    "notable": ["duplicate_detected", "conflict_detected", "conflict_resolved", "superseded", "consolidated", "decayed", "deleted", "updated", "persisted", "created", "validated", "rejected", "feedback"],
    "duplicates": ["duplicate_detected"],
    "conflicts": ["conflict_detected", "conflict_resolved", "superseded"],
    "consolidation": ["consolidated"],
    "decay": ["decayed", "deleted"],
    "versions": ["updated", "superseded"],
}


@router.get("/lifecycle/events")
def list_events(user: CurrentUser, db: DB, paging: PagingDep, project: str = "all", group: str = "notable"):
    _, pids = _scope(db, user, project)
    f = _event_filter(db, user, pids)
    if group in EVENT_GROUPS:
        f = {"$and": [f, {"kind": {"$in": EVENT_GROUPS[group]}}]}
    coll = mongo().memory_events
    total = coll.count_documents(f)
    docs = coll.find(f).sort("created_at", -1).skip(paging.offset).limit(paging.page_size)
    return {"items": [event_out(d) for d in docs], "total": total, "page": paging.page, "pageSize": paging.page_size}


@router.get("/lifecycle/events/{event_id}")
def get_event(event_id: str, user: CurrentUser, db: DB):
    pids = access.member_project_ids(db, user.id)
    try:
        oid = ObjectId(event_id)
    except Exception as e:  # noqa: BLE001
        raise NotFound("Event not found.") from e
    d = mongo().memory_events.find_one({"$and": [{"_id": oid}, _event_filter(db, user, pids)]})
    if d is None:
        raise NotFound("Event not found.")
    return event_out(d)


@router.get("/notifications")
def notifications(user: CurrentUser, db: DB):
    pids = access.member_project_ids(db, user.id)
    f = {"$and": [_event_filter(db, user, pids), {"kind": {"$in": ["superseded", "conflict_detected", "consolidated", "decayed"]}}]}
    return [event_out(d) for d in mongo().memory_events.find(f).sort("created_at", -1).limit(12)]


# ─── Overview and analytics ──────────────────────────────────────────────────
def _status_at(m: Memory, end: datetime) -> LifecycleStatus | None:
    if m.created_at > end:
        return None
    if m.status_changed_at > end and m.status in TERMINAL:
        return LifecycleStatus.active
    return m.status


@router.get("/dashboard/overview")
def overview(user: CurrentUser, db: DB, project: str = "all"):
    all_pids, pids = _scope(db, user, project)
    clause = access.readable_memory_clause(user.id, pids)
    if project != "all":
        clause = clause & (Memory.project_id == pids[0])
    memories = db.scalars(select(Memory).where(clause)).all()
    live = [m for m in memories if m.status != LifecycleStatus.deleted]
    now = datetime.now(timezone.utc)
    week = now - timedelta(days=7)
    ev = mongo().memory_events
    ef = _event_filter(db, user, pids)
    count = lambda kind: ev.count_documents({"$and": [ef, {"kind": kind}]})  # noqa: E731
    tf = _trace_filter(user, pids) if project == "all" else {"project_id": str(pids[0])}
    traces = list(mongo().retrieval_traces.find(tf, {"candidates.selected": 1, "agent_id": 1, "created_at": 1, "status": 1, "stages": 1, "blocked_by_access": 1}))
    ok = [t for t in traces if t.get("status") != "failed"]
    projects = db.scalars(select(Project).where(Project.id.in_(pids))).all() if pids else []
    agents = db.scalars(select(Agent)).all()
    agents = [a for a in agents if a.owner_id == user.id or {p.id for p in a.projects} & set(pids)]
    retr_by_agent: dict[str, int] = {}
    recent_by_agent: dict[str, int] = {}
    for t in traces:
        if t.get("agent_id"):
            retr_by_agent[t["agent_id"]] = retr_by_agent.get(t["agent_id"], 0) + 1
            if _aware(t["created_at"]) >= week:
                recent_by_agent[t["agent_id"]] = recent_by_agent.get(t["agent_id"], 0) + 1
    retr_by_project: dict[str, int] = {}
    for t in mongo().retrieval_traces.find({"project_id": {"$in": [str(p) for p in pids]}}, {"project_id": 1}):
        retr_by_project[t["project_id"]] = retr_by_project.get(t["project_id"], 0) + 1
    stations = {
        "propose": count("created"), "validate": count("validated"), "classify": count("classified"), "score": count("scored"),
        "embed": count("embedded") + len(traces), "dedupe": count("duplicate_detected") + count("conflict_detected"), "persist": count("persisted"),
        "active": sum(1 for m in live if m.status in RETRIEVABLE_STATUSES),
        "query": len(traces), "auth": len(traces), "vector": sum(len(t.get("candidates", [])) for t in ok),
        "access": sum(t.get("blocked_by_access", 0) for t in ok), "rank": len(ok),
        "topk": sum(sum(1 for c in t.get("candidates", []) if c.get("selected")) for t in ok), "agent": len({t.get("agent_id") for t in traces if t.get("agent_id")}),
        "update": count("updated"), "supersede": count("superseded"), "consolidate": count("consolidated"), "decay": count("decayed"),
        "personal": sum(1 for m in live if m.scope == MemoryScope.personal), "project": sum(1 for m in live if m.scope == MemoryScope.shared),
        "team": sum(1 for a in agents if a.projects),
    }
    types = ["architecture", "decision", "procedure", "research", "bug_fix", "preference"]
    statuses = [s.value for s in LifecycleStatus]
    edges = [0, 0.2, 0.4, 0.6, 0.8]
    recent = list(ev.find({"$and": [ef, {"kind": {"$in": EVENT_GROUPS["notable"]}}]}).sort("created_at", -1).limit(60))
    seen, recent_unique = set(), []
    for d in recent:
        key = d.get("memory_id") or str(d["_id"])
        if key in seen:
            continue
        seen.add(key)
        recent_unique.append(event_out(d))
        if len(recent_unique) == 8:
            break
    return {
        "kpis": {
            "total": len(live), "active": sum(1 for m in live if m.status in RETRIEVABLE_STATUSES), "agents": len(agents),
            "agentsOnline": sum(1 for a in agents if a.status.value == "connected"), "projects": len(projects),
            "projectsActive": sum(1 for p in projects if p.status.value == "active"), "retrievals": len(traces),
            "retrievals7d": sum(1 for t in traces if _aware(t["created_at"]) >= week), "created7d": sum(1 for m in live if m.created_at >= week),
            "superseded": sum(1 for m in live if m.status == LifecycleStatus.superseded),
        },
        "stations": stations,
        "byType": [{"type": t, "count": sum(1 for m in live if m.type_code == t)} for t in types],
        "byStatus": [{"status": s, "count": sum(1 for m in memories if m.status.value == s)} for s in statuses],
        "importanceBins": [{"bin": f"{lo:.1f}–{lo + 0.2:.1f}", "count": sum(1 for m in live if m.importance >= lo and (m.importance < lo + 0.2 or (i == 4 and m.importance <= 1)))} for i, lo in enumerate(edges)],
        "confidenceBins": [{"bin": f"{lo:.1f}–{lo + 0.2:.1f}", "count": sum(1 for m in live if m.confidence >= lo and (m.confidence < lo + 0.2 or (i == 4 and m.confidence <= 1)))} for i, lo in enumerate(edges)],
        "recent": recent_unique,
        "agents": sorted(
            [{**agent_out(db, a, retr_by_agent.get(str(a.id))).model_dump(by_alias=True, mode="json"), "recentRetrievals": recent_by_agent.get(str(a.id), 0)} for a in agents],
            key=lambda a: a["lastActiveAt"] or "", reverse=True,
        ),
        "projects": [project_out(db, p, retr_by_project.get(str(p.id))).model_dump(by_alias=True, mode="json") for p in projects],
    }


def _aware(d: datetime) -> datetime:
    return d if d.tzinfo else d.replace(tzinfo=timezone.utc)


def _pct(values: list[float], p: float) -> float:
    if not values:
        return 0.0
    s = sorted(values)
    return s[min(len(s) - 1, int(p / 100 * len(s)))]


@router.get("/analytics")
def analytics(user: CurrentUser, db: DB, project: str = "all", days: int = Query(42, ge=1, le=365)):
    _, pids = _scope(db, user, project)
    clause = access.readable_memory_clause(user.id, pids)
    if project != "all":
        clause = clause & (Memory.project_id == pids[0])
    memories = db.scalars(select(Memory).where(clause)).all()
    tf = _trace_filter(user, pids) if project == "all" else {"project_id": str(pids[0])}
    today = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    start = today - timedelta(days=days - 1)
    traces = list(mongo().retrieval_traces.find({"$and": [tf, {"created_at": {"$gte": start}}]}, {"created_at": 1, "latency_ms": 1, "status": 1, "stages": 1}))
    ev = list(mongo().memory_events.find({"$and": [_event_filter(db, user, pids), {"created_at": {"$gte": start}}, {"kind": {"$in": ["duplicate_detected", "consolidated", "decayed", "conflict_detected", "created"]}}]}, {"kind": 1, "created_at": 1, "decision": 1}))
    series = []
    for i in range(days):
        day = start + timedelta(days=i)
        end = min(day + timedelta(days=1) - timedelta(microseconds=1), datetime.now(timezone.utc))
        in_day = lambda d: day <= _aware(d) <= end  # noqa: E731
        st = [_status_at(m, end) for m in memories]
        tday = [t for t in traces if in_day(t["created_at"])]
        ok = [t for t in tday if t.get("status") != "failed"]
        lat = [t["latency_ms"] for t in ok]
        base = [sum(s["duration_ms"] for s in t.get("stages", []) if s["key"] in ("embed", "vector")) for t in ok]
        eday = [e for e in ev if in_day(e["created_at"])]
        series.append({
            "date": day.date().isoformat(),
            "total": sum(1 for s in st if s is not None and s != LifecycleStatus.deleted),
            "active": sum(1 for s in st if s in RETRIEVABLE_STATUSES),
            "created": sum(1 for m in memories if in_day(m.created_at)),
            "superseded": sum(1 for s in st if s == LifecycleStatus.superseded),
            "retrievals": len(tday),
            "latencyP50": _pct(lat, 50), "latencyP95": _pct(lat, 95), "baselineLatency": _pct(base, 50),
            "duplicates": sum(1 for e in eday if e["kind"] == "duplicate_detected"),
            "conflicts": sum(1 for e in eday if e["kind"] == "conflict_detected"),
            "consolidations": sum(1 for e in eday if e["kind"] in ("consolidated", "decayed")),
            "proposals": sum(1 for e in eday if e["kind"] == "created"),
            "merged": sum(1 for e in eday if e["kind"] == "duplicate_detected" and (e.get("decision") or "").startswith("Merged")),
        })
    return {"series": series}


# ─── Evaluation (PRD §10) ────────────────────────────────────────────────────
LABELLED = Path(__file__).resolve().parents[2] / "evaluation" / "labelled_queries.json"


@router.post("/analytics/evaluation")
def evaluation(user: CurrentUser, db: DB, weights: Weights | None = None, k: int = Query(3, ge=1, le=10)):
    queries = json.loads(LABELLED.read_text(encoding="utf-8")) if LABELLED.exists() else []
    pids = access.member_project_ids(db, user.id)
    visible = {c for c in db.scalars(select(Memory.code).where(access.readable_memory_clause(user.id, pids)))}
    agents = {a.name: a for a in db.scalars(select(Agent))}
    pb = pa = rb = ra = mb = ma = ob = 0.0
    per_query = []
    for q in queries:
        relevant = set(q["relevant"]) & visible
        if not relevant:
            continue
        agent = agents.get(q.get("agent", ""))
        try:
            res = retrieval.search(db, user, SearchRequest(query=q["query"], agent_id=agent.id if agent else None, top_k=k, weights=weights, record_trace=False))
        except Exception:  # noqa: BLE001 - agent not usable by this user: evaluate in the user's own scope
            res = retrieval.search(db, user, SearchRequest(query=q["query"], top_k=k, weights=weights, record_trace=False))
        base = [c.code for c in sorted(res.candidates, key=lambda c: c.baseline_rank)]
        adapt = [c.code for c in res.candidates if not c.filtered_reason]
        pb += precision_at_k(base, relevant, k)
        pa += precision_at_k(adapt, relevant, k)
        rb += recall_at_k(base, relevant, k)
        ra += recall_at_k(adapt, relevant, k)
        brr, arr = reciprocal_rank(base, relevant), reciprocal_rank(adapt, relevant)
        mb += brr
        ma += arr
        ob += sum(1 for c in sorted(res.candidates, key=lambda c: c.baseline_rank)[:k] if c.filtered_reason)
        per_query.append({"id": q["id"], "query": q["query"], "agentId": str(agent.id) if agent else None, "baselineRR": brr, "adaptiveRR": arr})
    n = max(1, len(per_query))
    return {
        "k": k, "queries": len(per_query), "outdatedBaseline": int(ob), "outdatedAdaptive": 0, "perQuery": per_query,
        "metrics": [
            {"key": "precision", "label": f"Precision@{k}", "baseline": pb / n, "adaptive": pa / n, "description": f"Share of the top {k} results that are labelled relevant."},
            {"key": "recall", "label": f"Recall@{k}", "baseline": rb / n, "adaptive": ra / n, "description": f"Share of all relevant memories that appear in the top {k}."},
            {"key": "mrr", "label": "MRR", "baseline": mb / n, "adaptive": ma / n, "description": "Mean reciprocal rank of the first relevant memory."},
        ],
    }
