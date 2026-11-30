"""Authenticated HTTP client for the AgentMemory FastAPI backend.

Responsibilities:
- Reads backend base URL and credentials from configuration (never hardcoded).
- Uses connection and request timeouts.
- Maps backend errors to concise MCP tool errors without leaking stack traces or secrets.
- Logs tool name, duration, status and correlation ID; avoids logging raw sensitive content.
"""
from __future__ import annotations

import asyncio
import logging
import time
import uuid
from typing import Any

import httpx

from agentmemory_mcp.config import MCPSettings

logger = logging.getLogger("agentmemory_mcp.client")


class BackendError(Exception):
    """Raised when the backend returns a non-success response."""

    def __init__(self, status_code: int, detail: str):
        self.status_code = status_code
        self.detail = detail
        super().__init__(f"Backend returned {status_code}: {detail}")


class MemoryBackendClient:
    """Thin async HTTP client that talks to the AgentMemory FastAPI backend."""

    def __init__(self, settings: MCPSettings) -> None:
        self._base_url = settings.api_url.rstrip("/") + settings.api_prefix
        self._timeout = settings.timeout
        self._agent_id = settings.agent_id.strip() or None
        self._headers: dict[str, str] = {
            "Content-Type": "application/json",
        }
        if settings.api_token:
            self._headers["Authorization"] = f"Bearer {settings.api_token}"

    def _correlation_id(self) -> str:
        return f"mcp-{uuid.uuid4().hex[:12]}"

    def _extract_error_detail(self, response: httpx.Response) -> str:
        try:
            body = response.json()
            if isinstance(body, dict):
                return str(body.get("message") or body.get("detail") or response.text[:200])
        except Exception:
            pass
        return response.text[:200]

    async def _request(
        self,
        method: str,
        path: str,
        *,
        json: dict[str, Any] | None = None,
        params: dict[str, Any] | None = None,
        operation: str = "request",
        client: httpx.AsyncClient | None = None,
    ) -> Any:
        """Execute an HTTP request to the backend with timeout, logging and error mapping."""
        url = f"{self._base_url}{path}"
        correlation_id = self._correlation_id()
        t_start = time.perf_counter()

        logger.info("-> %s %s [%s] %s", method, path, correlation_id, operation)
        try:
            if client is not None:
                response = await client.request(
                    method, url, headers=self._headers, json=json, params=params
                )
            else:
                async with httpx.AsyncClient(timeout=self._timeout) as owned:
                    response = await owned.request(
                        method, url, headers=self._headers, json=json, params=params
                    )
        except httpx.TimeoutException:
            duration = round((time.perf_counter() - t_start) * 1000, 1)
            logger.error("x %s timed out after %sms [%s]", operation, duration, correlation_id)
            raise BackendError(504, f"Backend request timed out after {self._timeout}s")
        except httpx.ConnectError:
            logger.error("x %s connection failed [%s]", operation, correlation_id)
            raise BackendError(503, "Cannot connect to AgentMemory backend. Is it running?")
        except httpx.HTTPError as exc:
            logger.error("x %s HTTP error: %s [%s]", operation, type(exc).__name__, correlation_id)
            raise BackendError(502, "Backend communication error")

        duration = round((time.perf_counter() - t_start) * 1000, 1)
        logger.info("<- %s %s %sms [%s]", response.status_code, operation, duration, correlation_id)

        if response.status_code >= 400:
            raise BackendError(response.status_code, self._extract_error_detail(response))

        return response.json()

    # ── Backend API methods ──────────────────────────────────────────────

    async def search_memories(
        self,
        query: str,
        *,
        project_id: str | None = None,
        memory_types: list[str] | None = None,
        top_k: int = 5,
    ) -> dict[str, Any]:
        """Call POST /memories/search with the given parameters."""
        payload: dict[str, Any] = {
            "query": query,
            "topK": top_k,
            "recordTrace": True,
        }
        if project_id:
            payload["projectId"] = project_id
        if memory_types:
            payload["memoryTypes"] = memory_types
        if self._agent_id:
            payload["agentId"] = self._agent_id
        return await self._request("POST", "/memories/search", json=payload, operation="search_memories")

    async def get_memory(
        self,
        memory_ref: str,
        *,
        client: httpx.AsyncClient | None = None,
    ) -> dict[str, Any]:
        """Call GET /memories/{ref} to retrieve full memory content and metadata."""
        return await self._request(
            "GET",
            f"/memories/{memory_ref}",
            operation="get_memory",
            client=client,
        )

    async def get_memories_batch(self, memory_ids: list[str]) -> dict[str, dict[str, Any]]:
        """Fetch full details for multiple memory IDs concurrently over a single HTTP client."""
        if not memory_ids:
            return {}

        async with httpx.AsyncClient(timeout=self._timeout) as client:
            tasks = [self.get_memory(mid, client=client) for mid in memory_ids]
            results = await asyncio.gather(*tasks, return_exceptions=True)

        details: dict[str, dict[str, Any]] = {}
        for mid, res in zip(memory_ids, results):
            if isinstance(res, dict):
                details[mid] = res
            else:
                logger.warning("Failed to hydrate memory %s: %s", mid, res)
        return details

    async def create_memory(
        self,
        *,
        title: str,
        content: str,
        project_id: str | None = None,
        memory_type: str | None = None,
        tags: list[str] | None = None,
        importance: float | None = None,
        confidence: float | None = None,
        supersedes: str | None = None,
    ) -> dict[str, Any]:
        """Call POST /memories to submit a candidate memory for ingestion."""
        payload: dict[str, Any] = {
            "title": title,
            "content": content,
            "scope": "shared" if project_id else "personal",
        }
        if project_id:
            payload["projectId"] = project_id
        if self._agent_id:
            payload["agentId"] = self._agent_id
        if memory_type:
            payload["type"] = memory_type
        if tags:
            payload["tags"] = tags
        if importance is not None:
            payload["importance"] = importance
        if confidence is not None:
            payload["confidence"] = confidence
        if supersedes:
            payload["supersedes"] = supersedes
        return await self._request("POST", "/memories", json=payload, operation="create_memory")

    async def list_projects(self) -> list[dict[str, Any]]:
        """Call GET /projects to get the user's projects (for name->UUID resolution)."""
        result = await self._request("GET", "/projects", operation="list_projects")
        return result if isinstance(result, list) else []

    async def get_me(self) -> dict[str, Any]:
        """Call GET /auth/me to verify the token and get user info."""
        return await self._request("GET", "/auth/me", operation="get_me")
