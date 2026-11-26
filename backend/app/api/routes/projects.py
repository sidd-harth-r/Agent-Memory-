import uuid

from fastapi import APIRouter, status
from sqlalchemy import func, select

from app.api.deps import DB, CurrentUser, PagingDep
from app.core.errors import Conflict, Forbidden, NotFound, Unprocessable
from app.models import Agent, AgentProject, LifecycleStatus, Memory, MemoryScope, Project, ProjectMember, ProjectRole, User
from app.models.entities import utcnow
from app.schemas.api import AgentOut, MemberIn, MemoryOut, Page, ProjectCreate, ProjectOut, ProjectUpdate
from app.services import access
from app.services.events import trace_counts
from app.services.serializers import agent_out, memory_out, project_out

router = APIRouter(prefix="/projects", tags=["projects"])


@router.get("", response_model=list[ProjectOut])
def list_projects(user: CurrentUser, db: DB):
    pids = access.member_project_ids(db, user.id)
    if not pids:
        return []
    counts = trace_counts("project_id")
    return [project_out(db, p, counts.get(str(p.id))) for p in db.scalars(select(Project).where(Project.id.in_(pids)).order_by(Project.name))]


def _attach_agents(db: DB, user, project: Project, agent_ids: list[uuid.UUID]) -> None:
    for aid in agent_ids:
        agent = db.get(Agent, aid)
        if agent is None or agent.owner_id != user.id and not (set(access.member_project_ids(db, agent.owner_id)) & {project.id}):
            raise Unprocessable(f"Agent {aid} cannot be attached: it must belong to you or to a project member.")
        if not db.get(AgentProject, (aid, project.id)):
            db.add(AgentProject(agent_id=aid, project_id=project.id))


@router.post("", response_model=ProjectOut, status_code=status.HTTP_201_CREATED)
def create_project(body: ProjectCreate, user: CurrentUser, db: DB):
    if db.scalar(select(Project.id).where(func.lower(Project.name) == body.name.strip().lower())):
        raise Conflict("A project with this name already exists.")
    p = Project(name=body.name.strip(), description=body.description.strip(), owner_id=user.id)
    db.add(p)
    db.flush()
    db.add(ProjectMember(project_id=p.id, user_id=user.id, role=ProjectRole.owner))
    for m in body.members:
        if m.user_id == user.id:
            continue
        if db.get(User, m.user_id) is None:
            raise Unprocessable(f"User {m.user_id} does not exist.")
        db.add(ProjectMember(project_id=p.id, user_id=m.user_id, role=m.role))
    db.flush()
    _attach_agents(db, user, p, body.agent_ids)
    db.commit()
    db.refresh(p)
    return project_out(db, p)


@router.get("/{project_id}", response_model=ProjectOut)
def get_project(project_id: uuid.UUID, user: CurrentUser, db: DB):
    p = access.require_project(db, user, project_id)
    return project_out(db, p, trace_counts("project_id").get(str(p.id)))


@router.patch("/{project_id}", response_model=ProjectOut)
def update_project(project_id: uuid.UUID, body: ProjectUpdate, user: CurrentUser, db: DB):
    p = access.require_project(db, user, project_id, access.MANAGE_ROLES)
    if body.name is not None:
        p.name = body.name.strip()
    if body.description is not None:
        p.description = body.description.strip()
    if body.status is not None:
        p.status = body.status
    p.last_activity_at = utcnow()
    db.commit()
    return project_out(db, p)


@router.post("/{project_id}/members", response_model=ProjectOut, status_code=status.HTTP_201_CREATED)
def add_member(project_id: uuid.UUID, body: MemberIn, user: CurrentUser, db: DB):
    p = access.require_project(db, user, project_id, access.MANAGE_ROLES)
    if db.get(User, body.user_id) is None:
        raise Unprocessable("That user does not exist.")
    existing = db.get(ProjectMember, (project_id, body.user_id))
    if existing:
        if existing.role == ProjectRole.owner:
            raise Forbidden("The owner's role cannot be changed.")
        existing.role = body.role
    else:
        db.add(ProjectMember(project_id=project_id, user_id=body.user_id, role=body.role))
    db.commit()
    db.refresh(p)
    return project_out(db, p)


@router.delete("/{project_id}/members/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_member(project_id: uuid.UUID, user_id: uuid.UUID, user: CurrentUser, db: DB):
    p = access.require_project(db, user, project_id, access.MANAGE_ROLES)
    member = db.get(ProjectMember, (project_id, user_id))
    if member is None:
        raise NotFound("That user is not a member of this project.")
    if member.role == ProjectRole.owner or user_id == p.owner_id:
        raise Forbidden("The project owner cannot be removed.")
    db.delete(member)
    db.commit()


@router.get("/{project_id}/memories", response_model=Page[MemoryOut])
def project_memories(project_id: uuid.UUID, user: CurrentUser, db: DB, paging: PagingDep):
    access.require_project(db, user, project_id)
    visible = (Memory.project_id == project_id) & (
        (Memory.scope == MemoryScope.shared) | (Memory.owner_id == user.id)
    ) & (Memory.status != LifecycleStatus.deleted)
    total = db.scalar(select(func.count()).where(visible)) or 0
    rows = db.scalars(select(Memory).where(visible).order_by(Memory.importance.desc()).offset(paging.offset).limit(paging.page_size)).all()
    return Page(items=[memory_out(db, m) for m in rows], total=total, page=paging.page, page_size=paging.page_size)


@router.get("/{project_id}/agents", response_model=list[AgentOut])
def project_agents(project_id: uuid.UUID, user: CurrentUser, db: DB):
    p = access.require_project(db, user, project_id)
    counts = trace_counts("agent_id")
    return [agent_out(db, a, counts.get(str(a.id))) for a in p.agents]
