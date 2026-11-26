"""Seed the development database with the demonstration scenario — through the real Memory Engine.

    python -m app.seed.run --reset

Nothing is inserted behind the engine's back: memories go through ingestion (validation, scoring, embedding,
duplicate and conflict detection), searches go through retrieval (traces, access log), and lifecycle actions use the
lifecycle service. Timestamps are back-dated so the Observatory has history. Every record is flagged is_seed.
"""
from __future__ import annotations

import argparse
import logging
import random
import sys
from datetime import datetime, timedelta, timezone

from sqlalchemy import select, text

from app.config import settings
from app.core.security import hash_password
from app.database.session import SessionLocal, get_mongo
from app.engine import ingestion, lifecycle, retrieval
from app.models import Agent, AgentProject, AgentProtocol, AgentStatus, ConflictStatus, Memory, MemoryConflict, Project, ProjectMember, ProjectRole, ProjectStatus, User
from app.schemas.api import ConflictResolveIn, ConsolidateIn, FeedbackIn, MemoryCreate, MemoryUpdate, SearchRequest
from app.seed import data as D

log = logging.getLogger("agentmemory.seed")

TABLES = [
    "memory_access_log", "memory_feedback", "memory_conflicts", "memory_relationships", "memory_consolidations", "memory_versions",
    "memory_embeddings", "memories", "agent_projects", "agents", "project_members", "projects", "system_settings", "users",
]


def reset(db) -> None:
    db.execute(text("TRUNCATE " + ", ".join(TABLES) + " RESTART IDENTITY CASCADE"))
    db.execute(text("ALTER SEQUENCE memory_code_seq RESTART WITH 1"))
    db.execute(text("ALTER SEQUENCE trace_code_seq RESTART WITH 10001"))
    db.commit()
    m = get_mongo()
    for coll in ("retrieval_traces", "memory_events"):
        m[coll].delete_many({})


def run(*, do_reset: bool, searches_per_day: float = 1.0, rng_seed: int = 20261112) -> dict:
    if settings.app_env == "production":
        raise SystemExit("Refusing to seed a production environment.")
    db = SessionLocal()
    if db.scalar(select(User.id).limit(1)) and not do_reset:
        raise SystemExit("The database already has users. Re-run with --reset to wipe it and load the demo scenario.")
    if do_reset:
        reset(db)
    now = datetime.now(timezone.utc).replace(microsecond=0)
    ago = lambda d, h=0, m=0: now - timedelta(days=d, hours=h, minutes=m)  # noqa: E731
    rand = random.Random(rng_seed)

    users = {}
    pw = hash_password(D.PASSWORD)
    for u in D.USERS:
        users[u["key"]] = User(email=u["email"], display_name=u["name"], role_title=u["role"], password_hash=pw, is_seed=True, created_at=ago(42), updated_at=ago(42))
        db.add(users[u["key"]])
    db.flush()
    projects = {}
    for p in D.PROJECTS:
        prj = Project(name=p["name"], description=p["description"], owner_id=users[p["owner"]].id, status=ProjectStatus(p["status"]), is_seed=True,
                      created_at=ago(p["days"]), updated_at=ago(p["days"]), last_activity_at=ago(p["days"]))
        db.add(prj)
        db.flush()
        db.add(ProjectMember(project_id=prj.id, user_id=users[p["owner"]].id, role=ProjectRole.owner, added_at=ago(p["days"])))
        for uk, role in p["members"].items():
            db.add(ProjectMember(project_id=prj.id, user_id=users[uk].id, role=ProjectRole(role), added_at=ago(p["days"])))
        projects[p["key"]] = prj
    db.flush()
    agents = {}
    for a in D.AGENTS:
        ag = Agent(name=a["name"], agent_type=a["type"], description=a["description"], owner_id=users[a["owner"]].id, protocol=AgentProtocol(a["protocol"]),
                   status=AgentStatus.idle, permissions=a["permissions"], is_seed=True, registered_at=ago(a["days"]))
        db.add(ag)
        db.flush()
        for pk in a["projects"]:
            db.add(AgentProject(agent_id=ag.id, project_id=projects[pk].id))
        agents[a["key"]] = ag
    db.commit()
    agent_cfg = {a["key"]: a for a in D.AGENTS}

    # ── Build one chronological timeline ──
    timeline: list[tuple[datetime, str, dict]] = []
    for m in D.MEMORIES:
        timeline.append((ago(m["days"], m.get("hours", 0)), "memory", m))
    for a in D.ACTIONS:
        timeline.append((ago(a["days"], a.get("hours", 0)), a["kind"], a))
    for s in D.PINNED_SEARCHES:
        timeline.append((ago(s["days"], s["hours"]), "search", {"agent": s["agent"], "query": s["query"]}))
    weighted = [t for t in D.QUERY_TEMPLATES for _ in range(t["weight"])]
    for day in range(41, -1, -1):
        n = round((2 + (42 - day) * 0.16 + rand.random() * 3) * searches_per_day)
        for _ in range(n):
            t = ago(day, rand.uniform(0.2, 23.5) if day else rand.uniform(0.2, 9))
            tpl = rand.choice(weighted)
            ak = rand.choice(tpl["agents"])
            if t < ago(agent_cfg[ak]["days"]):
                continue
            timeline.append((t, "search", {"agent": ak, "query": rand.choice(tpl["phrasings"])}))
    timeline.sort(key=lambda x: x[0])

    stats = {"stored": 0, "merged": 0, "rejected": 0, "superseded": 0, "held_for_review": 0, "searches": 0, "other": 0}
    adhoc = 0
    for at, kind, item in timeline:
        if kind in ("memory", "propose"):
            user = users[item["user"]]
            if kind == "memory":
                n = int(item["code"].split("-")[1])
            else:  # ad-hoc proposals that end up stored get codes from a separate range so fixed codes never collide
                adhoc += 1
                n = 900 + adhoc
            db.execute(text("SELECT setval('memory_code_seq', :n, false)"), {"n": n})
            body = MemoryCreate(
                title=item["title"], content=item["content"], type=item.get("type"), scope=item.get("scope", "shared"),
                project_id=projects[item["project"]].id if item.get("project") else None, agent_id=agents[item["agent"]].id if item.get("agent") else None,
                tags=item.get("tags", []), importance=item.get("importance"), supersedes=item.get("supersedes"),
            )
            res = ingestion.ingest(db, user, body, at=at, is_seed=True)
            stats[res.decision] += 1
            if kind == "memory" and (res.memory is None or res.memory.code != item["code"]):
                log.warning("Expected %s to be stored but the engine decided %s (%s)", item["code"], res.decision, res.reason)
            if item.get("resolve") and res.conflict_id:
                lifecycle.resolve_conflict(db, users[item.get("resolver", item["user"])], res.conflict_id, ConflictResolveIn(action=item["resolve"], note="Contradicts the verified architecture memory."), at=at + timedelta(hours=3))
        elif kind == "search":
            ag = agents[item["agent"]]
            retrieval.search(db, users[agent_cfg[item["agent"]]["owner"]], SearchRequest(query=item["query"], agent_id=ag.id, top_k=3 if ag.agent_type == "Documentation" else 5), at=at, is_seed=True)
            stats["searches"] += 1
        elif kind == "update":
            lifecycle.update_memory(db, users[item["user"]], item["code"], MemoryUpdate(content=item["content"], note=item["note"]), at=at)
            stats["other"] += 1
        elif kind == "consolidate":
            n = int(item["code"].split("-")[1])
            db.execute(text("SELECT setval('memory_code_seq', :n, false)"), {"n": n})
            lifecycle.consolidate(db, users[item["user"]], ConsolidateIn(source_ids=item["sources"], title=item["title"], content=item["content"], reason=item["reason"]), at=at, is_seed=True)
            stats["other"] += 1
        elif kind == "delete":
            lifecycle.delete_memory(db, users[item["user"]], item["code"], at=at)
            stats["other"] += 1
        elif kind == "decay":
            lifecycle.run_decay(db, users[item["user"]], dry_run=False, now=at)
            stats["other"] += 1
        elif kind == "feedback":
            lifecycle.give_feedback(db, users[item["user"]], item["code"], FeedbackIn(signal=item["signal"], agent_id=agents[item["agent"]].id), at=at)
            stats["other"] += 1

    # Next codes continue after the highest seeded one; mark seeded events; final agent states.
    top = max(int(c.split("-")[1]) for c in db.scalars(select(Memory.code)))
    db.execute(text("SELECT setval('memory_code_seq', :n, true)"), {"n": top})
    for a in D.AGENTS:
        agents[a["key"]].status = AgentStatus(a["status"])
    db.commit()
    get_mongo().memory_events.update_many({"created_at": {"$lte": now}}, {"$set": {"is_seed": True}})
    stats["memories"] = db.scalar(select(text("count(*)")).select_from(Memory)) or 0
    stats["open_conflicts"] = db.scalar(select(text("count(*)")).select_from(MemoryConflict).where(MemoryConflict.status == ConflictStatus.open)) or 0
    db.close()
    return stats


def main() -> None:
    logging.basicConfig(level=logging.WARNING, format="%(levelname)s %(name)s: %(message)s")
    ap = argparse.ArgumentParser(description="Load the AgentMemory demonstration scenario through the Memory Engine.")
    ap.add_argument("--reset", action="store_true", help="wipe users, projects, agents, memories, traces and events first")
    args = ap.parse_args()
    stats = run(do_reset=args.reset)
    print("Seed complete:", stats)
    print(f"Demo accounts (password '{D.PASSWORD}'):", ", ".join(u["email"] for u in D.USERS))
    sys.exit(0)


if __name__ == "__main__":
    main()
