import uuid

from fastapi import APIRouter, status
from sqlalchemy import select

from app.api.deps import DB, CurrentUser
from app.core.errors import Conflict, Forbidden
from app.models import Agent, AgentProject
from app.schemas.api import AgentCreate, AgentOut, AgentUpdate
from app.services import access
from app.services.events import trace_counts
from app.services.serializers import agent_out

router = APIRouter(prefix="/agents", tags=["agents"])


def _visible(db, user) -> list[Agent]:
    pids = set(access.member_project_ids(db, user.id))
    return [a for a in db.scalars(select(Agent).order_by(Agent.name)) if a.owner_id == user.id or {p.id for p in a.projects} & pids]


def _set_projects(db, user, agent: Agent, project_ids: list[uuid.UUID]) -> None:
    for pid in project_ids:
        access.require_project(db, user, pid, access.WRITE_ROLES)
    db.query(AgentProject).filter(AgentProject.agent_id == agent.id).delete()
    for pid in set(project_ids):
        db.add(AgentProject(agent_id=agent.id, project_id=pid))


@router.get("", response_model=list[AgentOut])
def list_agents(user: CurrentUser, db: DB):
    counts = trace_counts("agent_id")
    return [agent_out(db, a, counts.get(str(a.id))) for a in _visible(db, user)]


@router.post("", response_model=AgentOut, status_code=status.HTTP_201_CREATED)
def register_agent(body: AgentCreate, user: CurrentUser, db: DB):
    if db.scalar(select(Agent.id).where(Agent.owner_id == user.id, Agent.name == body.name.strip())):
        raise Conflict("You already have an agent with this name.")
    a = Agent(name=body.name.strip(), agent_type=body.agent_type.strip(), description=body.description.strip(), owner_id=user.id, protocol=body.protocol, permissions=body.permissions)
    db.add(a)
    db.flush()
    _set_projects(db, user, a, body.project_ids)
    db.commit()
    db.refresh(a)
    return agent_out(db, a)


@router.get("/{agent_id}", response_model=AgentOut)
def get_agent(agent_id: uuid.UUID, user: CurrentUser, db: DB):
    a = access.require_agent_usable(db, user, agent_id)
    return agent_out(db, a, trace_counts("agent_id").get(str(a.id)))


@router.patch("/{agent_id}", response_model=AgentOut)
def update_agent(agent_id: uuid.UUID, body: AgentUpdate, user: CurrentUser, db: DB):
    a = access.require_agent_usable(db, user, agent_id)
    if a.owner_id != user.id:
        raise Forbidden("Only the agent's owner can change it.")
    if body.name is not None:
        a.name = body.name.strip()
    if body.description is not None:
        a.description = body.description.strip()
    if body.status is not None:
        a.status = body.status
    if body.permissions is not None:
        a.permissions = body.permissions
    if body.project_ids is not None:
        _set_projects(db, user, a, body.project_ids)
    db.commit()
    db.refresh(a)
    return agent_out(db, a)
