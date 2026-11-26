"""Users: profile and the directory the frontend uses to render names."""
from fastapi import APIRouter
from sqlalchemy import select

from app.api.deps import DB, CurrentUser
from app.models import Agent, Memory, Project, ProjectMember, User
from app.schemas.api import ProfileUpdate, UserOut
from app.services import access
from app.services.events import trace_counts
from app.services.serializers import agent_out, project_out, user_out

router = APIRouter(tags=["users"])


@router.get("/users/me", response_model=UserOut)
def get_profile(user: CurrentUser):
    return user_out(user)


@router.patch("/users/me", response_model=UserOut)
def update_profile(body: ProfileUpdate, user: CurrentUser, db: DB):
    if body.display_name is not None:
        user.display_name = body.display_name.strip()
    if body.role_title is not None:
        user.role_title = body.role_title.strip() or None
    db.commit()
    return user_out(user)


@router.get("/users", response_model=list[UserOut])
def list_users(user: CurrentUser, db: DB):
    """All active users (needed to add project members). Returns no secrets."""
    return [user_out(u) for u in db.scalars(select(User).where(User.is_active).order_by(User.display_name))]


@router.get("/directory")
def directory(user: CurrentUser, db: DB):
    """Everything the UI needs to render names: visible users, agents, projects and memory index."""
    pids = access.member_project_ids(db, user.id)
    projects = db.scalars(select(Project).where(Project.id.in_(pids)).order_by(Project.name)).all() if pids else []
    co_member_ids = set(db.scalars(select(ProjectMember.user_id).where(ProjectMember.project_id.in_(pids)))) | {user.id} if pids else {user.id}
    users = db.scalars(select(User).where(User.id.in_(co_member_ids)).order_by(User.display_name)).all()
    agents = db.scalars(select(Agent).order_by(Agent.name)).all()
    visible_agents = [a for a in agents if a.owner_id == user.id or {p.id for p in a.projects} & set(pids)]
    retr_agent = trace_counts("agent_id")
    retr_project = trace_counts("project_id")
    mems = db.execute(
        select(Memory.id, Memory.code, Memory.title, Memory.status, Memory.project_id, Memory.scope, Memory.type_code, Memory.agent_id, Memory.created_at,
               Memory.status_changed_at, Memory.superseded_by_id, Memory.consolidated_into_id, Memory.access_count, Memory.version)
        .where(access.readable_memory_clause(user.id, pids))
        .order_by(Memory.code)
    ).all()
    code_of = {m.id: m.code for m in mems}
    return {
        "users": [user_out(u).model_dump(by_alias=True) for u in users],
        "agents": [agent_out(db, a, retr_agent.get(str(a.id))).model_dump(by_alias=True) for a in visible_agents],
        "projects": [project_out(db, p, retr_project.get(str(p.id))).model_dump(by_alias=True) for p in projects],
        "memories": [
            {
                "id": str(m.id), "code": m.code, "title": m.title, "status": m.status.value, "projectId": str(m.project_id) if m.project_id else None,
                "scope": m.scope.value, "type": m.type_code, "agentId": str(m.agent_id) if m.agent_id else None, "createdAt": m.created_at.isoformat(),
                "statusChangedAt": m.status_changed_at.isoformat(), "supersededBy": code_of.get(m.superseded_by_id), "consolidatedInto": code_of.get(m.consolidated_into_id),
                "accessCount": m.access_count, "version": m.version,
            }
            for m in mems
        ],
    }
