"""Pydantic request/response schemas. JSON uses camelCase (matches the frontend); Python uses snake_case."""
from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Generic, Literal, TypeVar

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator
from pydantic.alias_generators import to_camel

from app.models.entities import (
    AGENT_TOOLS,
    AgentProtocol,
    AgentStatus,
    ConflictStatus,
    FeedbackSignal,
    LifecycleStatus,
    MemoryScope,
    ProjectRole,
    ProjectStatus,
    ValueSource,
)

T = TypeVar("T")

MemoryTypeCode = Literal["architecture", "decision", "procedure", "research", "bug_fix", "preference"]


class CamelModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, from_attributes=True)


class Page(CamelModel, Generic[T]):
    items: list[T]
    total: int
    page: int
    page_size: int


class ErrorBody(CamelModel):
    code: str
    message: str
    details: Any | None = None


# ─── Auth & users ────────────────────────────────────────────────────────────
class RegisterRequest(CamelModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    display_name: str = Field(min_length=2, max_length=120)
    role_title: str | None = Field(default=None, max_length=120)


class LoginRequest(CamelModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class UserOut(CamelModel):
    id: uuid.UUID
    email: str
    display_name: str
    role_title: str | None
    initials: str
    is_seed: bool
    created_at: datetime


class TokenOut(CamelModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserOut


class ProfileUpdate(CamelModel):
    display_name: str | None = Field(default=None, min_length=2, max_length=120)
    role_title: str | None = Field(default=None, max_length=120)


# ─── Projects ────────────────────────────────────────────────────────────────
class MemberIn(CamelModel):
    user_id: uuid.UUID
    role: ProjectRole = ProjectRole.member

    @field_validator("role")
    @classmethod
    def no_second_owner(cls, v: ProjectRole) -> ProjectRole:
        if v == ProjectRole.owner:
            raise ValueError("Ownership cannot be assigned through membership; the creator is the owner.")
        return v


class MemberOut(CamelModel):
    user_id: uuid.UUID
    role: ProjectRole
    added_at: datetime


class ProjectCreate(CamelModel):
    name: str = Field(min_length=3, max_length=160)
    description: str = Field(default="", max_length=4000)
    members: list[MemberIn] = []
    agent_ids: list[uuid.UUID] = []


class ProjectUpdate(CamelModel):
    name: str | None = Field(default=None, min_length=3, max_length=160)
    description: str | None = Field(default=None, max_length=4000)
    status: ProjectStatus | None = None


class ProjectOut(CamelModel):
    id: uuid.UUID
    name: str
    description: str
    owner_id: uuid.UUID
    status: ProjectStatus
    members: list[MemberOut]
    agent_ids: list[uuid.UUID]
    shared_memory_count: int = 0
    personal_memory_count: int = 0
    retrieval_count: int = 0
    is_seed: bool
    created_at: datetime
    last_activity_at: datetime


# ─── Agents ──────────────────────────────────────────────────────────────────
AgentTool = Literal[AGENT_TOOLS]  # type: ignore[valid-type]


class AgentCreate(CamelModel):
    name: str = Field(min_length=2, max_length=120)
    agent_type: str = Field(min_length=2, max_length=40)
    description: str = Field(default="", max_length=2000)
    protocol: AgentProtocol = AgentProtocol.REST
    permissions: list[str] = ["memory_store", "memory_search", "memory_get"]
    project_ids: list[uuid.UUID] = []

    @field_validator("permissions")
    @classmethod
    def valid_tools(cls, v: list[str]) -> list[str]:
        bad = [p for p in v if p not in AGENT_TOOLS]
        if bad:
            raise ValueError(f"Unknown permissions: {', '.join(bad)}")
        return sorted(set(v), key=AGENT_TOOLS.index)


class AgentUpdate(CamelModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=2000)
    status: AgentStatus | None = None
    permissions: list[str] | None = None
    project_ids: list[uuid.UUID] | None = None

    @field_validator("permissions")
    @classmethod
    def valid_tools(cls, v: list[str] | None) -> list[str] | None:
        if v is None:
            return v
        return AgentCreate.valid_tools(v)  # type: ignore[call-arg]


class AgentOut(CamelModel):
    id: uuid.UUID
    name: str
    agent_type: str
    description: str
    owner_id: uuid.UUID
    project_ids: list[uuid.UUID]
    status: AgentStatus
    protocol: AgentProtocol
    permissions: list[str]
    memories_contributed: int = 0
    retrieval_count: int = 0
    is_seed: bool
    registered_at: datetime
    last_active_at: datetime | None


# ─── Memories ────────────────────────────────────────────────────────────────
class MemoryCreate(CamelModel):
    """A candidate memory. The engine decides what happens to it."""

    title: str = Field(max_length=200)
    content: str = Field(max_length=8000)
    type: MemoryTypeCode | None = None
    scope: MemoryScope = MemoryScope.shared
    project_id: uuid.UUID | None = None
    agent_id: uuid.UUID | None = None
    tags: list[str] = []
    importance: float | None = Field(default=None, ge=0, le=1)
    confidence: float | None = Field(default=None, ge=0, le=1)
    supersedes: str | None = Field(default=None, description="Code or id of a memory this candidate is meant to replace")


class MemoryUpdate(CamelModel):
    title: str | None = Field(default=None, max_length=200)
    content: str | None = Field(default=None, max_length=8000)
    type: MemoryTypeCode | None = None
    tags: list[str] | None = None
    importance: float | None = Field(default=None, ge=0, le=1)
    confidence: float | None = Field(default=None, ge=0, le=1)
    scope: MemoryScope | None = None
    project_id: uuid.UUID | None = None
    note: str = Field(default="", max_length=500)


class MemoryVersionOut(CamelModel):
    version: int
    title: str
    content: str
    importance: float
    confidence: float
    change_note: str
    changed_by_user_id: uuid.UUID | None
    changed_by_agent_id: uuid.UUID | None
    created_at: datetime


class AccessOut(CamelModel):
    agent_id: uuid.UUID | None
    user_id: uuid.UUID
    trace_code: str
    rank: int
    final_score: float
    accessed_at: datetime


class MemoryOut(CamelModel):
    id: uuid.UUID
    code: str
    title: str
    content: str
    type: str
    type_source: ValueSource
    scope: MemoryScope
    project_id: uuid.UUID | None
    owner_id: uuid.UUID
    agent_id: uuid.UUID | None
    status: LifecycleStatus
    status_changed_at: datetime
    importance: float
    importance_computed: float
    importance_source: ValueSource
    confidence: float
    confidence_computed: float
    confidence_provided: float | None
    tags: list[str]
    version: int
    superseded_by: str | None = None
    supersedes: str | None = None
    consolidated_into: str | None = None
    related: list[str] = []
    access_count: int
    last_accessed_at: datetime | None
    embedding_model: str | None = None
    is_seed: bool
    created_at: datetime
    updated_at: datetime


class MemoryDetailOut(MemoryOut):
    versions: list[MemoryVersionOut] = []
    access_history: list[AccessOut] = []


class IngestionStep(CamelModel):
    step: str
    outcome: str
    detail: str = ""
    duration_ms: float = 0.0


class IngestionResult(CamelModel):
    decision: Literal["stored", "merged", "rejected", "superseded", "held_for_review"]
    reason: str
    memory: MemoryOut | None = None
    related_memory: str | None = None
    similarity: float | None = None
    conflict_id: uuid.UUID | None = None
    steps: list[IngestionStep]


class FeedbackIn(CamelModel):
    signal: FeedbackSignal
    comment: str = Field(default="", max_length=1000)
    agent_id: uuid.UUID | None = None
    trace_code: str | None = None


class ConsolidateIn(CamelModel):
    source_ids: list[str] = Field(min_length=2, max_length=20)
    title: str = Field(min_length=6, max_length=200)
    content: str = Field(min_length=20, max_length=8000)
    reason: str = Field(default="", max_length=500)


class ConflictOut(CamelModel):
    id: uuid.UUID
    existing_memory: str
    new_memory: str | None
    candidate_title: str
    similarity: float
    reason: str
    status: ConflictStatus
    resolution_note: str
    detected_at: datetime
    resolved_at: datetime | None


class ConflictResolveIn(CamelModel):
    action: Literal["supersede", "reject_new", "keep_both"]
    note: str = Field(default="", max_length=500)


# ─── Search ──────────────────────────────────────────────────────────────────
class Weights(CamelModel):
    similarity: float = Field(ge=0, le=1)
    importance: float = Field(ge=0, le=1)
    recency: float = Field(ge=0, le=1)
    confidence: float = Field(ge=0, le=1)
    access: float = Field(ge=0, le=1)


class SearchRequest(CamelModel):
    query: str = Field(min_length=2, max_length=500)
    agent_id: uuid.UUID | None = None
    project_id: uuid.UUID | None = None
    memory_types: list[MemoryTypeCode] | None = Field(default=None, description="Filter results to these memory types")
    top_k: int = Field(default=5, ge=1, le=20)
    weights: Weights | None = None
    record_trace: bool = True


class ScoreComponents(CamelModel):
    similarity: float
    importance: float
    recency: float
    confidence: float
    access: float


class RankedCandidate(CamelModel):
    memory_id: uuid.UUID
    code: str
    scores: ScoreComponents
    cosine: float = Field(description="Raw cosine similarity (what the vector-only baseline ranks by)")
    final_score: float
    baseline_rank: int
    adaptive_rank: int
    selected: bool
    filtered_reason: str | None = None


class StageOut(CamelModel):
    key: str
    label: str
    duration_ms: float
    detail: str


class SearchResponse(CamelModel):
    trace_code: str | None
    query: str
    candidates: list[RankedCandidate]
    indexed: int
    blocked_by_access: int
    stages: list[StageOut]
    latency_ms: float
    weights: Weights
    embedding_model: str


class SettingsOut(CamelModel):
    weights: Weights
    thresholds: dict[str, float]
    embedding_model: str
    embedding_dimensions: int
    candidate_pool: int


class SettingsUpdate(CamelModel):
    weights: Weights | None = None
    thresholds: dict[str, float] | None = None


class ApiTokenCreate(CamelModel):
    name: str = Field(min_length=2, max_length=120)
    expires_days: int | None = Field(default=90, ge=1, le=3650)


class ApiTokenOut(CamelModel):
    id: uuid.UUID
    name: str
    token_prefix: str
    expires_at: datetime | None
    last_used_at: datetime | None
    revoked_at: datetime | None
    created_at: datetime


class ApiTokenCreatedOut(ApiTokenOut):
    token: str
