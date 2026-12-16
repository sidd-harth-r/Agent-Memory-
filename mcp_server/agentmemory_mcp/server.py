"""AgentMemory MCP Server — exposes memory retrieval, search and storage tools to MCP-compatible IDE agents.

This server is a thin adapter over the existing AgentMemory FastAPI backend.
It does NOT duplicate backend business logic (embedding, ranking, deduplication, conflict detection).
All memory intelligence remains in the backend.

Tools:
    get_relevant_context — Retrieve relevant project memories before a coding task.
    search_memories      — Search for a specific historical fact or decision.
    propose_memory       — Submit a durable project fact or decision for storage.
"""
from __future__ import annotations

import logging
import sys
import time
import uuid
from typing import Any

from mcp.server.mcpserver import MCPServer
from mcp.server.transport_security import TransportSecuritySettings
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from agentmemory_mcp.backend_client import (
    BackendError,
    MemoryBackendClient,
    get_effective_token,
    reset_request_auth,
    set_request_auth,
    token_fingerprint,
)
from agentmemory_mcp.config import get_settings

# ── Configuration & logging ──────────────────────────────────────────────────

settings = get_settings()

logging.basicConfig(
    level=getattr(logging, settings.log_level.upper(), logging.INFO),
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    stream=sys.stderr,
)
logger = logging.getLogger("agentmemory_mcp")

# ── MCP Server ───────────────────────────────────────────────────────────────

mcp = MCPServer(
    name="AgentMemory",
    instructions=(
        "AgentMemory provides persistent project memory for AI coding agents. "
        "Use get_relevant_context before coding tasks when previous decisions, architecture, "
        "or conventions may affect the solution. "
        "Use search_memories when a specific historical fact or decision is needed. "
        "Use propose_memory after meaningful work to save durable project knowledge."
    ),
)

backend = MemoryBackendClient(settings)

VALID_MEMORY_TYPES = frozenset({
    "architecture",
    "decision",
    "procedure",
    "research",
    "bug_fix",
    "preference",
})

# ── Per-user project resolution cache (isolated by token fingerprint) ────────

_project_caches: dict[str, tuple[float, dict[str, str]]] = {}  # fingerprint -> (expires_at, {name.lower() -> uuid})
_MAX_CACHED_USERS = 256


async def _resolve_project_id(project: str) -> str:
    """Resolve a project name or UUID string to a UUID string.

    If `project` is already a valid UUID, return it directly.
    Otherwise, fetch the caller's project list and match by name (case-insensitive).
    Cache is strictly isolated per caller token fingerprint and bounded by TTL.
    """
    cleaned = project.strip()
    if not cleaned:
        raise ValueError("Project identifier cannot be empty.")

    try:
        return str(uuid.UUID(cleaned))
    except ValueError:
        pass

    fp = token_fingerprint(get_effective_token(settings.api_token))
    now = time.monotonic()
    ttl = settings.project_cache_ttl

    cached_entry = _project_caches.get(fp)
    mapping: dict[str, str] | None = None
    if cached_entry is not None and ttl > 0 and cached_entry[0] > now:
        mapping = cached_entry[1]

    if mapping is None:
        try:
            projects = await backend.list_projects()
            mapping = {p["name"].lower(): str(p["id"]) for p in projects}
        except BackendError:
            mapping = {}
        if ttl > 0:
            if len(_project_caches) >= _MAX_CACHED_USERS:
                _project_caches.clear()
            _project_caches[fp] = (now + ttl, mapping)

    resolved = mapping.get(cleaned.lower())
    if resolved is None:
        # Refresh once in case a new project was created
        try:
            projects = await backend.list_projects()
            mapping = {p["name"].lower(): str(p["id"]) for p in projects}
            if ttl > 0:
                _project_caches[fp] = (now + ttl, mapping)
        except BackendError:
            pass
        resolved = mapping.get(cleaned.lower())

    if resolved is None:
        available = ", ".join(sorted(mapping.keys())) if mapping else "(none loaded)"
        raise ValueError(
            f"Project '{cleaned}' not found. Use a valid project UUID or exact project name. "
            f"Available projects: {available}"
        )
    return resolved


def _invalidate_project_cache() -> None:
    """Clear all cached project mappings so the next resolution fetches fresh data."""
    _project_caches.clear()


async def _missing_project_message() -> str:
    """Return an actionable message prompting the agent to ask the user for project_id."""
    available_str = ""
    try:
        projects = await backend.list_projects()
        names = sorted(p["name"] for p in projects if p.get("name"))
        if names:
            available_str = f" Available projects: {', '.join(names)}."
        else:
            available_str = " No projects found for this account yet — create one in the AgentMemory Web UI first."
    except BackendError:
        pass
    return (
        "project_id is required (AGENTMEMORY_DEFAULT_PROJECT is not set). "
        "Ask the user which AgentMemory project this workspace belongs to (and recommend adding it to AGENTS.md), "
        f"then retry with project_id.{available_str}"
    )


# ── Formatting & shared execution helpers ───────────────────────────────────

def _truncate_content(text: str, limit: int) -> tuple[str, bool]:
    if len(text) <= limit:
        return text, False
    return text[:limit].rstrip() + "… [truncated]", True


def _format_search_results(
    response: dict[str, Any],
    details_by_id: dict[str, dict[str, Any]] | None = None,
    *,
    max_results: int = 10,
    project_id: str | None = None,
) -> dict[str, Any]:
    """Transform the backend SearchResponse + hydrated memory records into a bounded MCP result."""
    details_by_id = details_by_id or {}
    candidates = response.get("candidates", [])
    selected = [c for c in candidates if c.get("selected", False)][:max_results]

    memories: list[dict[str, Any]] = []
    any_truncated = False
    for c in selected:
        mid = str(c.get("memoryId", c.get("memory_id", "")))
        detail = details_by_id.get(mid, {})
        raw_content = detail.get("content", "")
        content, truncated = _truncate_content(raw_content, settings.max_content_chars)
        if truncated:
            any_truncated = True

        entry: dict[str, Any] = {
            "memory_id": mid,
            "code": c.get("code", detail.get("code", "")),
            "type": detail.get("type", ""),
            "title": detail.get("title", ""),
            "content": content,
            "relevance_score": round(c.get("finalScore", c.get("final_score", 0)), 4),
            "cosine_similarity": round(c.get("cosine", 0), 4),
            "rank": c.get("adaptiveRank", c.get("adaptive_rank", 0)),
        }
        if detail.get("tags"):
            entry["tags"] = detail["tags"]
        if detail.get("updatedAt") or detail.get("updated_at"):
            entry["updated_at"] = detail.get("updatedAt", detail.get("updated_at"))
        if detail.get("version") is not None:
            entry["version"] = detail["version"]
        if detail.get("projectId") or detail.get("project_id"):
            entry["project_id"] = detail.get("projectId", detail.get("project_id"))
        memories.append(entry)

    result: dict[str, Any] = {
        "query": response.get("query", ""),
        "project_id": project_id,
        "memories": memories,
        "result_count": len(memories),
        "total_indexed": response.get("indexed", 0),
        "latency_ms": response.get("latencyMs", response.get("latency_ms", 0)),
        "embedding_model": response.get("embeddingModel", response.get("embedding_model", "")),
    }
    if any_truncated:
        result["truncated"] = True
    return result


async def _execute_search(
    *,
    query: str,
    project_id: str | None,
    memory_types: list[str] | None,
    top_k: int,
    operation_label: str,
) -> dict[str, Any]:
    """Shared retrieval flow: validate -> resolve project -> backend search -> hydrate details -> format."""
    cleaned_query = query.strip()
    if len(cleaned_query) < 2:
        return {"error": "Query must be at least 2 characters.", "memories": [], "result_count": 0}
    if len(cleaned_query) > 500:
        cleaned_query = cleaned_query[:500]

    target_project = (project_id or "").strip() or settings.default_project.strip() or None
    resolved_pid: str | None = None
    if target_project:
        try:
            resolved_pid = await _resolve_project_id(target_project)
        except ValueError as exc:
            return {"error": str(exc), "memories": [], "result_count": 0}
    elif settings.require_project_id:
        return {"error": await _missing_project_message(), "memories": [], "result_count": 0}

    bounded_k = max(1, min(20, top_k))

    try:
        response = await backend.search_memories(
            query=cleaned_query,
            project_id=resolved_pid,
            memory_types=memory_types,
            top_k=bounded_k,
        )
    except BackendError as exc:
        logger.error("%s failed: %s", operation_label, exc)
        return {
            "error": f"Memory retrieval unavailable ({exc.status_code}): {exc.detail}",
            "memories": [],
            "result_count": 0,
        }

    selected_ids = [
        str(c.get("memoryId", c.get("memory_id", "")))
        for c in response.get("candidates", [])
        if c.get("selected", False)
    ][:bounded_k]

    details_by_id: dict[str, dict[str, Any]] = {}
    if selected_ids:
        details_by_id = await backend.get_memories_batch(selected_ids)

    return _format_search_results(
        response,
        details_by_id,
        max_results=bounded_k,
        project_id=resolved_pid,
    )


# ── MCP Tools ────────────────────────────────────────────────────────────────

@mcp.tool()
async def get_relevant_context(
    query: str,
    project_id: str | None = None,
    max_memories: int = 8,
) -> dict[str, Any]:
    """Retrieve relevant historical project memories before planning or executing a coding task.

    Call this BEFORE implementing, modifying, debugging, or continuing project work when
    previous architectural decisions, conventions, configurations, or unfinished work may
    affect the solution — especially for prompts like 'continue', 'as before',
    'our existing architecture', or 'add a feature following our conventions'.

    Do NOT call this for unrelated general-knowledge questions (e.g. 'explain binary search trees').

    Args:
        query: Description of the coding task or topic needing context (2-500 chars).
        project_id: Project UUID or exact project name to scope retrieval (recommended). If omitted, uses AGENTMEMORY_DEFAULT_PROJECT or searches across authorized projects.
        max_memories: Maximum number of memories to return (1-20, default 8).
    """
    return await _execute_search(
        query=query,
        project_id=project_id,
        memory_types=None,
        top_k=max_memories,
        operation_label="get_relevant_context",
    )


@mcp.tool()
async def search_memories(
    query: str,
    project_id: str | None = None,
    memory_type: str | None = None,
    max_results: int = 5,
) -> dict[str, Any]:
    """Search project memory for a specific historical fact, decision, convention, bug fix, or preference.

    Call this when you need a targeted past detail — for example: 'which database did we select?',
    'what authentication design was agreed?', 'how are migrations run?', or when verifying a
    specific prior decision or preference.

    Args:
        query: Specific question or keywords to search for (2-500 chars).
        project_id: Project UUID or exact project name to scope search (recommended). If omitted, uses AGENTMEMORY_DEFAULT_PROJECT or searches across authorized projects.
        memory_type: Optional type filter — one of: architecture, decision, procedure, research, bug_fix, preference.
        max_results: Maximum results to return (1-20, default 5).
    """
    if memory_type is not None:
        normalized_type = memory_type.strip().lower()
        if normalized_type not in VALID_MEMORY_TYPES:
            return {
                "error": (
                    f"Invalid memory_type '{memory_type}'. "
                    f"Must be one of: {', '.join(sorted(VALID_MEMORY_TYPES))}."
                ),
                "memories": [],
                "result_count": 0,
            }
        memory_types = [normalized_type]
    else:
        memory_types = None

    return await _execute_search(
        query=query,
        project_id=project_id,
        memory_types=memory_types,
        top_k=max_results,
        operation_label="search_memories",
    )


@mcp.tool()
async def propose_memory(
    title: str,
    content: str,
    project_id: str | None = None,
    memory_type: str = "decision",
    tags: list[str] | None = None,
    confidence: float | None = None,
    evidence_summary: str | None = None,
    supersedes: str | None = None,
) -> dict[str, Any]:
    """Submit a durable project fact, decision, convention, or preference for validation, deduplication, and storage by AgentMemory.

    Call this AFTER meaningful work to persist durable knowledge useful in future sessions:
    confirmed architectural decisions, project configurations, durable implementation details,
    explicit user preferences, important constraints, or explicit 'remember this' requests.

    Do NOT store: passwords, API keys, private keys, access tokens, temporary errors,
    speculative guesses, every user prompt, or trivial chat details. The backend performs
    validation, secret detection, deduplication, and conflict resolution, and returns the
    authoritative decision (stored, merged, rejected, superseded, or held_for_review).

    Args:
        title: Concise summary title (6-200 chars).
        content: Durable factual content (20-8000 chars) including rationale or context.
        project_id: Project UUID or exact project name. Falls back to AGENTMEMORY_DEFAULT_PROJECT if set.
        memory_type: One of: architecture, decision, procedure, research, bug_fix, preference. Default: decision.
        tags: Optional list of categorization tags (e.g. ['auth', 'jwt']).
        confidence: Optional confidence score (0.0-1.0). Omit to let the backend compute it.
        evidence_summary: Optional concise evidence or source note (e.g. 'Confirmed by user in IDE session').
        supersedes: Optional memory code (e.g. 'M-0042') or UUID of an older memory this replaces.
    """
    target_project = (project_id or "").strip() or settings.default_project.strip()
    if not target_project:
        return {
            "status": "error",
            "reason": await _missing_project_message(),
        }

    try:
        resolved_pid = await _resolve_project_id(target_project)
    except ValueError as exc:
        return {"status": "error", "reason": str(exc)}

    cleaned_title = title.strip()
    cleaned_content = content.strip()
    if evidence_summary and evidence_summary.strip():
        ev = evidence_summary.strip()
        if ev.lower() not in cleaned_content.lower():
            cleaned_content = f"{cleaned_content}\nEvidence: {ev}"

    if len(cleaned_title) < 6 or len(cleaned_title) > 200:
        return {"status": "error", "reason": "Title must be between 6 and 200 characters."}
    if len(cleaned_content) < 20 or len(cleaned_content) > 8000:
        return {"status": "error", "reason": "Content must be between 20 and 8000 characters."}

    normalized_type = memory_type.strip().lower()
    if normalized_type not in VALID_MEMORY_TYPES:
        return {
            "status": "error",
            "reason": f"Invalid memory_type '{memory_type}'. Must be one of: {', '.join(sorted(VALID_MEMORY_TYPES))}",
        }

    if confidence is not None and not (0.0 <= confidence <= 1.0):
        return {"status": "error", "reason": "Confidence must be between 0.0 and 1.0."}

    try:
        response = await backend.create_memory(
            title=cleaned_title,
            content=cleaned_content,
            project_id=resolved_pid,
            memory_type=normalized_type,
            tags=tags or [],
            confidence=confidence,
            supersedes=supersedes.strip() if supersedes else None,
        )
    except BackendError as exc:
        logger.error("propose_memory failed: %s", exc)
        return {"status": "error", "reason": f"Memory storage failed ({exc.status_code}): {exc.detail}"}

    decision = response.get("decision", "unknown")
    reason = response.get("reason", "")
    memory = response.get("memory")
    related = response.get("relatedMemory", response.get("related_memory"))

    result: dict[str, Any] = {
        "status": decision,
        "persisted": decision in ("stored", "merged", "superseded", "held_for_review"),
        "reason": reason,
    }

    if memory:
        result["memory_code"] = memory.get("code", "")
        result["memory_id"] = memory.get("id", "")
        result["memory_status"] = memory.get("status", "")

    if related:
        result["related_memory"] = related

    conflict_id = response.get("conflictId", response.get("conflict_id"))
    if conflict_id:
        result["conflict_id"] = str(conflict_id)

    similarity = response.get("similarity")
    if similarity is not None:
        result["similarity"] = round(similarity, 3)

    steps = response.get("steps", [])
    if steps:
        result["pipeline_steps"] = [
            {"step": s.get("step", ""), "outcome": s.get("outcome", "")}
            for s in steps
        ]

    return result


# ── Streamable HTTP ASGI wrapper & Entry point ──────────────────────────────

class AuthPassThroughMiddleware:
    """ASGI middleware for per-user Bearer token pass-through on Streamable HTTP.

    - Serves unauthenticated GET /health for container/proxy liveness checks.
    - Extracts `Authorization: Bearer <token>` and optional `X-Agent-Id` into async
      ContextVars so concurrent sessions never share credentials or cached state.
    - Rejects unauthenticated MCP requests with 401 when `mcp_require_auth` is True.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        path = scope.get("path", "")
        if path == "/health":
            resp = JSONResponse(
                {
                    "status": "ok",
                    "service": "agentmemory-mcp",
                    "transport": "streamable-http",
                    "endpoint": settings.mcp_path,
                }
            )
            await resp(scope, receive, send)
            return

        headers = {k.decode("latin-1").lower(): v.decode("latin-1") for k, v in scope.get("headers", [])}
        auth_header = headers.get("authorization", "").strip()
        bearer_token: str | None = None
        if auth_header.lower().startswith("bearer "):
            candidate = auth_header[7:].strip()
            if candidate:
                bearer_token = candidate

        if bearer_token is None and settings.mcp_allow_env_token_fallback and settings.api_token.strip():
            bearer_token = settings.api_token.strip()

        if settings.mcp_require_auth and not bearer_token:
            resp = JSONResponse(
                {"error": "Authentication required. Provide Authorization: Bearer <token>."},
                status_code=401,
                headers={"WWW-Authenticate": "Bearer"},
            )
            await resp(scope, receive, send)
            return

        agent_id = headers.get("x-agent-id", "").strip() or None
        ctx_tokens = set_request_auth(bearer_token, agent_id)
        try:
            await self.app(scope, receive, send)
        finally:
            reset_request_auth(ctx_tokens)


def create_http_app() -> ASGIApp:
    """Build the Streamable HTTP Starlette/ASGI app with DNS rebinding and token pass-through."""
    transport_security = TransportSecuritySettings(
        enable_dns_rebinding_protection=settings.mcp_dns_rebinding_protection,
        allowed_hosts=settings.allowed_hosts_list,
        allowed_origins=settings.allowed_origins_list,
    )
    starlette_app = mcp.streamable_http_app(
        streamable_http_path=settings.mcp_path,
        stateless_http=settings.mcp_stateless_http,
        transport_security=transport_security,
        host=settings.mcp_host,
    )
    return AuthPassThroughMiddleware(starlette_app)


def main(
    transport: str | None = None,
    host: str | None = None,
    port: int | None = None,
) -> None:
    """Run the AgentMemory MCP server on stdio or streamable-http transport."""
    selected_transport = (transport or settings.mcp_transport).strip().lower()

    if selected_transport == "stdio":
        if not settings.api_token:
            logger.warning(
                "AGENTMEMORY_API_TOKEN is not set. The server will start but backend calls will fail with 401. "
                "Set the token in .env or as an environment variable."
            )
        logger.info("AgentMemory MCP server starting — backend: %s, transport: stdio", settings.api_url)
        mcp.run(transport="stdio")
        return

    if selected_transport in ("streamable-http", "streamable_http", "http"):
        import uvicorn

        bind_host = host or settings.mcp_host
        bind_port = port or settings.mcp_port
        logger.info(
            "AgentMemory MCP server starting — backend: %s, transport: streamable-http, listen: %s:%s%s, require_auth: %s",
            settings.api_url,
            bind_host,
            bind_port,
            settings.mcp_path,
            settings.mcp_require_auth,
        )
        uvicorn.run(
            create_http_app(),
            host=bind_host,
            port=bind_port,
            log_level=settings.log_level.lower(),
        )
        return

    raise ValueError(f"Unsupported MCP transport '{selected_transport}'. Use 'stdio' or 'streamable-http'.")


if __name__ == "__main__":
    main()
