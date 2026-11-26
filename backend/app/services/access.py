"""Access-control rules (docs/database.md §5). Single source of truth for read/write decisions."""
from __future__ import annotations

import uuid

from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.core.errors import Forbidden, NotFound
from app.models import Agent, AgentProject, Memory, MemoryScope, Project, ProjectMember, ProjectRole, User

WRITE_ROLES = {ProjectRole.owner, ProjectRole.maintainer, ProjectRole.member}
MANAGE_ROLES = {ProjectRole.owner, ProjectRole.maintainer}


def project_role(db: Session, user_id: uuid.UUID, project_id: uuid.UUID) -> ProjectRole | None:
    return db.scalar(select(ProjectMember.role).where(ProjectMember.project_id == project_id, ProjectMember.user_id == user_id))


def member_project_ids(db: Session, user_id: uuid.UUID) -> list[uuid.UUID]:
    return list(db.scalars(select(ProjectMember.project_id).where(ProjectMember.user_id == user_id)))


def require_project(db: Session, user: User, project_id: uuid.UUID, roles: set[ProjectRole] | None = None) -> Project:
    project = db.get(Project, project_id)
    role = project_role(db, user.id, project_id) if project else None
    if project is None or role is None:
        # Non-members get 404, not 403, so project existence is not disclosed.
        raise NotFound("Project not found.")
    if roles is not None and role not in roles:
        raise Forbidden(f"Your role ({role.value}) does not allow this action on the project.")
    return project


def readable_memory_clause(user_id: uuid.UUID, project_ids: list[uuid.UUID]):
    """SQL predicate: memories the user may read."""
    personal = and_(Memory.scope == MemoryScope.personal, Memory.owner_id == user_id)
    shared = and_(Memory.scope == MemoryScope.shared, Memory.project_id.in_(project_ids)) if project_ids else None
    return or_(personal, shared) if shared is not None else personal


def can_read_memory(db: Session, user: User, memory: Memory) -> bool:
    if memory.scope == MemoryScope.personal:
        return memory.owner_id == user.id
    return memory.project_id is not None and project_role(db, user.id, memory.project_id) is not None


def require_memory_read(db: Session, user: User, memory: Memory | None) -> Memory:
    if memory is None or not can_read_memory(db, user, memory):
        raise NotFound("Memory not found.")
    return memory


def require_memory_write(db: Session, user: User, memory: Memory) -> None:
    require_memory_read(db, user, memory)
    if memory.owner_id == user.id:
        return
    if memory.scope == MemoryScope.shared and memory.project_id:
        role = project_role(db, user.id, memory.project_id)
        if role in MANAGE_ROLES:
            return
    raise Forbidden("Only the memory's owner or a project maintainer can change it.")


def require_can_create_in(db: Session, user: User, scope: MemoryScope, project_id: uuid.UUID | None) -> None:
    if scope == MemoryScope.shared:
        if project_id is None:
            raise Forbidden("Shared memories need a project.")
        require_project(db, user, project_id, WRITE_ROLES)
    elif project_id is not None:
        require_project(db, user, project_id)  # personal memory tagged with a project: must still be a member


def require_agent_usable(db: Session, user: User, agent_id: uuid.UUID) -> Agent:
    """A user may act through an agent they own, or one attached to a project they belong to."""
    agent = db.get(Agent, agent_id)
    if agent is None:
        raise NotFound("Agent not found.")
    if agent.owner_id == user.id:
        return agent
    mine = set(member_project_ids(db, user.id))
    if mine & {p.id for p in agent.projects}:
        return agent
    raise NotFound("Agent not found.")


def agent_project_ids(db: Session, agent_id: uuid.UUID) -> list[uuid.UUID]:
    return list(db.scalars(select(AgentProject.project_id).where(AgentProject.agent_id == agent_id)))


def effective_search_scope(db: Session, user: User, agent: Agent | None) -> tuple[list[uuid.UUID], bool]:
    """(project ids whose shared memories are visible, whether the user's personal memories are visible)."""
    user_projects = set(member_project_ids(db, user.id))
    if agent is None:
        return sorted(user_projects), True
    agent_projects = set(agent_project_ids(db, agent.id))
    return sorted(user_projects & agent_projects), agent.owner_id == user.id
