"""Unit and MCP protocol tests for the AgentMemory MCP server.

Tests verify:
- MCP server startup and tool discovery (unit + live stdio MCP protocol handshake)
- Input validation for all three tools
- Backend client error handling and timeouts
- Project name -> UUID resolution
- Memory content hydration and bounding
"""
from __future__ import annotations

import os
import sys
from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

# Ensure the package is importable
MCP_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(MCP_ROOT))

# Set required env vars before importing server
os.environ.setdefault("AGENTMEMORY_API_URL", "http://127.0.0.1:8000")
os.environ.setdefault("AGENTMEMORY_API_TOKEN", "test-token-for-unit-tests")

from agentmemory_mcp.backend_client import BackendError, MemoryBackendClient
from agentmemory_mcp.config import get_settings
from agentmemory_mcp.server import (
    _format_search_results,
    _invalidate_project_cache,
    _resolve_project_id,
    get_relevant_context,
    mcp,
    propose_memory,
    search_memories,
)


# ── Fixtures ─────────────────────────────────────────────────────────────────

SAMPLE_SEARCH_RESPONSE = {
    "traceCode": "TR-10001",
    "query": "authentication approach",
    "candidates": [
        {
            "memoryId": "11111111-1111-1111-1111-111111111111",
            "code": "M-0001",
            "scores": {"similarity": 0.95, "importance": 0.80, "recency": 0.70, "confidence": 0.85, "access": 0.30},
            "cosine": 0.89,
            "finalScore": 0.82,
            "baselineRank": 1,
            "adaptiveRank": 1,
            "selected": True,
            "filteredReason": None,
        },
        {
            "memoryId": "22222222-2222-2222-2222-222222222222",
            "code": "M-0002",
            "scores": {"similarity": 0.60, "importance": 0.70, "recency": 0.50, "confidence": 0.75, "access": 0.10},
            "cosine": 0.72,
            "finalScore": 0.58,
            "baselineRank": 2,
            "adaptiveRank": 2,
            "selected": True,
            "filteredReason": None,
        },
        {
            "memoryId": "33333333-3333-3333-3333-333333333333",
            "code": "M-0003",
            "scores": {"similarity": 0.30, "importance": 0.40, "recency": 0.20, "confidence": 0.50, "access": 0.05},
            "cosine": 0.55,
            "finalScore": 0.30,
            "baselineRank": 3,
            "adaptiveRank": 3,
            "selected": False,
            "filteredReason": None,
        },
    ],
    "indexed": 42,
    "blockedByAccess": 5,
    "stages": [],
    "latencyMs": 123.4,
    "weights": {"similarity": 0.45, "importance": 0.20, "recency": 0.15, "confidence": 0.12, "access": 0.08},
    "embeddingModel": "BAAI/bge-small-en-v1.5",
}

SAMPLE_MEMORY_DETAILS = {
    "11111111-1111-1111-1111-111111111111": {
        "id": "11111111-1111-1111-1111-111111111111",
        "code": "M-0001",
        "type": "decision",
        "title": "Use JWT access tokens for API authentication",
        "content": "All API routes use HS256 JWT access tokens via HTTPBearer dependency.",
        "tags": ["auth", "jwt"],
        "version": 1,
        "updatedAt": "2026-11-20T10:00:00Z",
        "projectId": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
    },
    "22222222-2222-2222-2222-222222222222": {
        "id": "22222222-2222-2222-2222-222222222222",
        "code": "M-0002",
        "type": "architecture",
        "title": "PostgreSQL + pgvector for embeddings",
        "content": "Structured data and 384-dim embeddings live in PostgreSQL 16 with pgvector.",
        "tags": ["postgresql", "pgvector"],
        "version": 2,
        "updatedAt": "2026-11-21T12:00:00Z",
        "projectId": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
    },
}

SAMPLE_INGESTION_RESULT = {
    "decision": "stored",
    "reason": "Validated, scored, embedded; no duplicate or conflict.",
    "memory": {
        "id": "44444444-4444-4444-4444-444444444444",
        "code": "M-0010",
        "title": "Project uses PostgreSQL",
        "content": "The project database is PostgreSQL with pgvector extension for embedding storage.",
        "type": "architecture",
        "status": "active",
    },
    "relatedMemory": None,
    "similarity": None,
    "conflictId": None,
    "steps": [
        {"step": "validation", "outcome": "passed", "detail": "Length, content and secret checks passed"},
        {"step": "classification", "outcome": "architecture", "detail": "Provided as architecture"},
        {"step": "persistence", "outcome": "stored", "detail": "No duplicate or conflict"},
    ],
}

SAMPLE_PROJECTS = [
    {"id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", "name": "AgentMemory"},
    {"id": "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", "name": "MyWebApp"},
]


# ── Configuration tests ─────────────────────────────────────────────────────

class TestConfig:
    def test_settings_load(self):
        s = get_settings()
        assert s.api_url == "http://127.0.0.1:8000"
        assert s.timeout == 20

    def test_default_top_k(self):
        s = get_settings()
        assert s.default_top_k == 8
        assert s.search_top_k == 5


# ── Response formatting tests ────────────────────────────────────────────────

class TestFormatting:
    def test_format_search_results_selects_only_selected_and_hydrates(self):
        result = _format_search_results(SAMPLE_SEARCH_RESPONSE, SAMPLE_MEMORY_DETAILS, max_results=10)
        assert result["result_count"] == 2
        assert len(result["memories"]) == 2
        first = result["memories"][0]
        assert first["code"] == "M-0001"
        assert first["type"] == "decision"
        assert first["title"] == "Use JWT access tokens for API authentication"
        assert "HTTPBearer" in first["content"]
        assert first["tags"] == ["auth", "jwt"]

    def test_format_search_results_respects_max(self):
        result = _format_search_results(SAMPLE_SEARCH_RESPONSE, SAMPLE_MEMORY_DETAILS, max_results=1)
        assert result["result_count"] == 1

    def test_format_search_results_truncates_long_content(self):
        long_details = {
            "11111111-1111-1111-1111-111111111111": {
                "title": "Long memory",
                "content": "x" * 3000,
                "type": "architecture",
            }
        }
        result = _format_search_results(SAMPLE_SEARCH_RESPONSE, long_details, max_results=1)
        assert result.get("truncated") is True
        assert result["memories"][0]["content"].endswith("… [truncated]")
        assert len(result["memories"][0]["content"]) < 1600

    def test_format_search_results_includes_metadata(self):
        result = _format_search_results(SAMPLE_SEARCH_RESPONSE, SAMPLE_MEMORY_DETAILS)
        assert result["total_indexed"] == 42
        assert result["embedding_model"] == "BAAI/bge-small-en-v1.5"
        assert result["latency_ms"] == 123.4


# ── Project resolution tests ────────────────────────────────────────────────

class TestProjectResolution:
    @pytest.fixture(autouse=True)
    def _clear_cache(self):
        _invalidate_project_cache()
        yield
        _invalidate_project_cache()

    @pytest.mark.asyncio
    async def test_uuid_passthrough(self):
        result = await _resolve_project_id("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa")
        assert result == "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"

    @pytest.mark.asyncio
    async def test_name_resolution(self):
        with patch.object(MemoryBackendClient, "list_projects", new_callable=AsyncMock, return_value=SAMPLE_PROJECTS):
            result = await _resolve_project_id("AgentMemory")
            assert result == "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"

    @pytest.mark.asyncio
    async def test_name_case_insensitive(self):
        with patch.object(MemoryBackendClient, "list_projects", new_callable=AsyncMock, return_value=SAMPLE_PROJECTS):
            result = await _resolve_project_id("agentmemory")
            assert result == "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"

    @pytest.mark.asyncio
    async def test_unknown_project_raises(self):
        with patch.object(MemoryBackendClient, "list_projects", new_callable=AsyncMock, return_value=SAMPLE_PROJECTS):
            with pytest.raises(ValueError, match="not found"):
                await _resolve_project_id("NonExistentProject")


# ── Tool tests (with mocked backend) ────────────────────────────────────────

class TestGetRelevantContext:
    @pytest.fixture(autouse=True)
    def _clear_cache(self):
        _invalidate_project_cache()
        yield
        _invalidate_project_cache()

    @pytest.mark.asyncio
    async def test_success_with_hydration(self):
        with (
            patch.object(MemoryBackendClient, "search_memories", new_callable=AsyncMock, return_value=SAMPLE_SEARCH_RESPONSE),
            patch.object(MemoryBackendClient, "get_memories_batch", new_callable=AsyncMock, return_value=SAMPLE_MEMORY_DETAILS),
        ):
            result = await get_relevant_context(
                query="authentication approach",
                project_id="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
            )
            assert result["result_count"] == 2
            assert result["memories"][0]["code"] == "M-0001"
            assert result["memories"][0]["title"] == "Use JWT access tokens for API authentication"
            assert "HTTPBearer" in result["memories"][0]["content"]

    @pytest.mark.asyncio
    async def test_clamps_max_memories(self):
        with (
            patch.object(MemoryBackendClient, "search_memories", new_callable=AsyncMock, return_value=SAMPLE_SEARCH_RESPONSE) as mock,
            patch.object(MemoryBackendClient, "get_memories_batch", new_callable=AsyncMock, return_value=SAMPLE_MEMORY_DETAILS),
        ):
            await get_relevant_context(
                query="test query",
                project_id="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
                max_memories=50,
            )
            assert mock.call_args[1]["top_k"] == 20

    @pytest.mark.asyncio
    async def test_short_query_rejected(self):
        result = await get_relevant_context(query="a", project_id="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa")
        assert "error" in result
        assert result["result_count"] == 0

    @pytest.mark.asyncio
    async def test_backend_error_returns_graceful_error(self):
        with patch.object(MemoryBackendClient, "search_memories", new_callable=AsyncMock, side_effect=BackendError(503, "Backend down")):
            result = await get_relevant_context(
                query="test query",
                project_id="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
            )
            assert "error" in result
            assert result["result_count"] == 0

    @pytest.mark.asyncio
    async def test_invalid_project(self):
        with patch.object(MemoryBackendClient, "list_projects", new_callable=AsyncMock, return_value=[]):
            result = await get_relevant_context(query="test query", project_id="NonExistent")
            assert "error" in result

    @pytest.mark.asyncio
    async def test_missing_project_id_prompts_when_required(self, monkeypatch):
        from agentmemory_mcp import server as srv

        monkeypatch.setattr(srv.settings, "default_project", "")
        monkeypatch.setattr(srv.settings, "require_project_id", True)
        with patch.object(
            MemoryBackendClient,
            "list_projects",
            new_callable=AsyncMock,
            return_value=[{"id": "11111111-1111-1111-1111-111111111111", "name": "My App"}],
        ):
            result = await get_relevant_context(query="architecture decisions")
        assert result["result_count"] == 0
        assert "project_id is required" in result["error"]
        assert "AGENTS.md" in result["error"]
        assert "My App" in result["error"]

    @pytest.mark.asyncio
    async def test_missing_project_id_allows_global_search_when_disabled(self, monkeypatch):
        from agentmemory_mcp import server as srv

        monkeypatch.setattr(srv.settings, "default_project", "")
        monkeypatch.setattr(srv.settings, "require_project_id", False)
        with (
            patch.object(MemoryBackendClient, "search_memories", new_callable=AsyncMock, return_value=SAMPLE_SEARCH_RESPONSE) as mock,
            patch.object(MemoryBackendClient, "get_memories_batch", new_callable=AsyncMock, return_value=SAMPLE_MEMORY_DETAILS),
        ):
            result = await get_relevant_context(query="architecture decisions")
        assert result["result_count"] == 2
        assert mock.call_args[1]["project_id"] is None


class TestSearchMemories:
    @pytest.fixture(autouse=True)
    def _clear_cache(self):
        _invalidate_project_cache()
        yield
        _invalidate_project_cache()

    @pytest.mark.asyncio
    async def test_success_with_type_filter(self):
        with (
            patch.object(MemoryBackendClient, "search_memories", new_callable=AsyncMock, return_value=SAMPLE_SEARCH_RESPONSE) as mock,
            patch.object(MemoryBackendClient, "get_memories_batch", new_callable=AsyncMock, return_value=SAMPLE_MEMORY_DETAILS),
        ):
            result = await search_memories(
                query="database choice",
                project_id="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
                memory_type="decision",
            )
            assert result["result_count"] == 2
            assert mock.call_args[1]["memory_types"] == ["decision"]

    @pytest.mark.asyncio
    async def test_invalid_memory_type_rejected(self):
        result = await search_memories(
            query="database choice",
            project_id="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
            memory_type="bogus_type",
        )
        assert "error" in result
        assert "Invalid memory_type" in result["error"]

    @pytest.mark.asyncio
    async def test_success_without_type_filter(self):
        with (
            patch.object(MemoryBackendClient, "search_memories", new_callable=AsyncMock, return_value=SAMPLE_SEARCH_RESPONSE) as mock,
            patch.object(MemoryBackendClient, "get_memories_batch", new_callable=AsyncMock, return_value=SAMPLE_MEMORY_DETAILS),
        ):
            await search_memories(
                query="general search",
                project_id="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
            )
            assert mock.call_args[1]["memory_types"] is None


class TestProposeMemory:
    @pytest.fixture(autouse=True)
    def _clear_cache(self):
        _invalidate_project_cache()
        yield
        _invalidate_project_cache()

    @pytest.mark.asyncio
    async def test_success(self):
        with patch.object(MemoryBackendClient, "create_memory", new_callable=AsyncMock, return_value=SAMPLE_INGESTION_RESULT) as mock:
            result = await propose_memory(
                project_id="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
                title="Project uses PostgreSQL",
                content="The project database is PostgreSQL with pgvector extension for embedding storage.",
                memory_type="architecture",
                tags=["database", "postgresql"],
                evidence_summary="Verified in docker-compose.yml",
            )
            assert result["status"] == "stored"
            assert result["persisted"] is True
            assert result["memory_code"] == "M-0010"
            assert "Evidence: Verified in docker-compose.yml" in mock.call_args[1]["content"]

    @pytest.mark.asyncio
    async def test_missing_project_id_rejected(self, monkeypatch):
        from agentmemory_mcp import server as srv

        monkeypatch.setattr(srv.settings, "default_project", "")
        result = await propose_memory(
            title="Valid Title Here",
            content="This content is long enough to pass validation checks.",
        )
        assert result["status"] == "error"
        assert "project_id is required" in result["reason"]

    @pytest.mark.asyncio
    async def test_title_too_short(self):
        result = await propose_memory(
            project_id="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
            title="Hi",
            content="This content is long enough to pass validation checks.",
            memory_type="decision",
        )
        assert result["status"] == "error"
        assert "Title" in result["reason"]

    @pytest.mark.asyncio
    async def test_content_too_short(self):
        result = await propose_memory(
            project_id="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
            title="Valid Title Here",
            content="Too short",
            memory_type="decision",
        )
        assert result["status"] == "error"
        assert "Content" in result["reason"]

    @pytest.mark.asyncio
    async def test_invalid_type(self):
        result = await propose_memory(
            project_id="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
            title="Valid Title Here",
            content="This content is long enough for validation.",
            memory_type="invalid_type",
        )
        assert result["status"] == "error"
        assert "Invalid memory_type" in result["reason"]

    @pytest.mark.asyncio
    async def test_invalid_confidence(self):
        result = await propose_memory(
            project_id="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
            title="Valid Title Here",
            content="This content is long enough for validation.",
            confidence=1.5,
        )
        assert result["status"] == "error"
        assert "Confidence" in result["reason"]

    @pytest.mark.asyncio
    async def test_rejected_reports_not_persisted(self):
        rejected = {
            "decision": "rejected",
            "reason": "Content appears to contain an API key; secrets are never stored as memories.",
            "memory": None,
            "steps": [{"step": "validation", "outcome": "rejected"}],
        }
        with patch.object(MemoryBackendClient, "create_memory", new_callable=AsyncMock, return_value=rejected):
            result = await propose_memory(
                project_id="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
                title="API key configuration",
                content="Set api_key=sk-live-abcdefghijklmnopqrstuvwx1234 in production.",
            )
            assert result["status"] == "rejected"
            assert result["persisted"] is False

    @pytest.mark.asyncio
    async def test_merged_response(self):
        merged_result = {**SAMPLE_INGESTION_RESULT, "decision": "merged", "reason": "Duplicate of M-0001", "relatedMemory": "M-0001", "similarity": 0.95}
        with patch.object(MemoryBackendClient, "create_memory", new_callable=AsyncMock, return_value=merged_result):
            result = await propose_memory(
                project_id="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
                title="Project uses PostgreSQL",
                content="The project database is PostgreSQL with pgvector for embeddings.",
                memory_type="architecture",
            )
            assert result["status"] == "merged"
            assert result["persisted"] is True
            assert result["related_memory"] == "M-0001"

    @pytest.mark.asyncio
    async def test_backend_error(self):
        with patch.object(MemoryBackendClient, "create_memory", new_callable=AsyncMock, side_effect=BackendError(500, "Internal error")):
            result = await propose_memory(
                project_id="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
                title="Valid Title Here",
                content="This content is long enough for validation checks.",
                memory_type="decision",
            )
            assert result["status"] == "error"


# ── MCP Server discovery & live stdio protocol handshake tests ──────────────

class TestMCPServerProtocol:
    def test_server_has_correct_name(self):
        assert mcp.name == "AgentMemory"

    def test_server_has_three_tools(self):
        tools = mcp._tool_manager._tools
        assert set(tools.keys()) == {"get_relevant_context", "search_memories", "propose_memory"}

    @pytest.mark.asyncio
    async def test_stdio_protocol_handshake_and_tool_discovery(self):
        """Launch run_server.py over stdio and verify MCP protocol initialize + list_tools + call_tool error handling."""
        server_params = StdioServerParameters(
            command=sys.executable,
            args=[str(MCP_ROOT / "run_server.py")],
            env={
                **os.environ,
                "AGENTMEMORY_API_URL": "http://127.0.0.1:19999",  # unreachable port to test safe error handling
                "AGENTMEMORY_API_TOKEN": "dummy-token",
                "AGENTMEMORY_TIMEOUT": "2",
            },
        )
        async with stdio_client(server_params) as (read_stream, write_stream):
            async with ClientSession(read_stream, write_stream) as session:
                init_result = await session.initialize()
                assert init_result.server_info.name == "AgentMemory"

                tools_result = await session.list_tools()
                names = {t.name for t in tools_result.tools}
                assert names == {"get_relevant_context", "search_memories", "propose_memory"}

                # Calling a tool when backend is down must return a structured error, not crash the MCP server
                call_result = await session.call_tool(
                    "get_relevant_context",
                    arguments={"query": "database architecture", "project_id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"},
                )
                assert not call_result.is_error
                text = call_result.content[0].text
                assert "Memory retrieval unavailable" in text
