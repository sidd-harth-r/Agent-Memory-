"""Live end-to-end MCP protocol tests against the running FastAPI backend + PostgreSQL + MongoDB.

Skipped automatically unless AGENTMEMORY_LIVE_E2E=1 is set in the environment.
Cleans up any test memories it creates via DELETE /api/v1/memories/{code}.
"""
from __future__ import annotations

import json
import os
import sys
import uuid
from pathlib import Path

import httpx
import pytest
from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client

MCP_ROOT = Path(__file__).resolve().parent.parent
LIVE_ENABLED = os.environ.get("AGENTMEMORY_LIVE_E2E") == "1"

pytestmark = pytest.mark.skipif(not LIVE_ENABLED, reason="Set AGENTMEMORY_LIVE_E2E=1 to run live E2E tests")


def _load_env_file() -> dict[str, str]:
    env = dict(os.environ)
    env_path = MCP_ROOT / ".env"
    if env_path.exists():
        for line in env_path.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                env[k.strip()] = v.strip()
    return env


def _server_params(extra_env: dict[str, str] | None = None) -> StdioServerParameters:
    env = _load_env_file()
    if extra_env:
        env.update(extra_env)
    return StdioServerParameters(
        command=sys.executable,
        args=[str(MCP_ROOT / "run_server.py")],
        env=env,
    )


def _parse_tool_json(call_result) -> dict:
    assert not call_result.is_error, f"Tool returned MCP error: {call_result.content}"
    text = call_result.content[0].text
    return json.loads(text)


@pytest.mark.asyncio
async def test_live_e2e_retrieval_storage_dedupe_supersession_and_continuity():
    env = _load_env_file()
    api_url = env.get("AGENTMEMORY_API_URL", "http://127.0.0.1:8000").rstrip("/")
    token = env.get("AGENTMEMORY_API_TOKEN", "")
    assert token, "AGENTMEMORY_API_TOKEN must be set in environment or mcp_server/.env"

    headers = {"Authorization": f"Bearer {token}"}
    created_codes: list[str] = []
    nonce = uuid.uuid4().hex[:8]
    project_name = "AgentMemory Platform Development"

    try:
        # ── Session 1: Discovery, Retrieval, Search, and Storage ────────────
        async with stdio_client(_server_params()) as (r1, w1):
            async with ClientSession(r1, w1) as session1:
                init = await session1.initialize()
                assert init.server_info.name == "AgentMemory"

                tools = await session1.list_tools()
                assert {t.name for t in tools.tools} == {
                    "get_relevant_context",
                    "search_memories",
                    "propose_memory",
                }

                # 1. get_relevant_context on seeded project by name
                ctx = _parse_tool_json(
                    await session1.call_tool(
                        "get_relevant_context",
                        arguments={
                            "query": "database architecture PostgreSQL pgvector",
                            "project_id": project_name,
                            "max_memories": 5,
                        },
                    )
                )
                assert ctx["result_count"] > 0
                assert any("PostgreSQL" in m["content"] or "pgvector" in m["content"] for m in ctx["memories"])
                assert all(m.get("title") and m.get("content") for m in ctx["memories"])

                # 2. search_memories with memory_type filter
                bugs = _parse_tool_json(
                    await session1.call_tool(
                        "search_memories",
                        arguments={
                            "query": "embedding worker bug",
                            "project_id": project_name,
                            "memory_type": "bug_fix",
                            "max_results": 5,
                        },
                    )
                )
                assert bugs["result_count"] > 0
                assert all(m["type"] == "bug_fix" for m in bugs["memories"])

                # 3. propose_memory -> store durable decision
                stored = _parse_tool_json(
                    await session1.call_tool(
                        "propose_memory",
                        arguments={
                            "project_id": project_name,
                            "title": f"E2E test rate limiter uses token bucket ({nonce})",
                            "content": f"Service {nonce} enforces API rate limiting with a Redis-backed token bucket at 120 requests per minute.",
                            "memory_type": "architecture",
                            "tags": ["e2e-test", "rate-limit"],
                            "confidence": 0.92,
                            "evidence_summary": "Verified in E2E integration test suite.",
                        },
                    )
                )
                assert stored["status"] == "stored"
                assert stored["persisted"] is True
                code1 = stored["memory_code"]
                created_codes.append(code1)

                # 4. Exact duplicate rejected
                dup = _parse_tool_json(
                    await session1.call_tool(
                        "propose_memory",
                        arguments={
                            "project_id": project_name,
                            "title": f"E2E test rate limiter uses token bucket ({nonce})",
                            "content": f"Service {nonce} enforces API rate limiting with a Redis-backed token bucket at 120 requests per minute.",
                            "memory_type": "architecture",
                            "evidence_summary": "Verified in E2E integration test suite.",
                        },
                    )
                )
                assert dup["status"] == "rejected"
                assert dup["persisted"] is False

                # 5. Secret rejected
                secret = _parse_tool_json(
                    await session1.call_tool(
                        "propose_memory",
                        arguments={
                            "project_id": project_name,
                            "title": "Stripe API key for billing service",
                            "content": "Set api_key=sk-live-abcdefghijklmnopqrstuvwx1234 in production environment.",
                            "memory_type": "procedure",
                        },
                    )
                )
                assert secret["status"] == "rejected"
                assert secret["persisted"] is False

                # 6. Supersede previous decision
                superseded = _parse_tool_json(
                    await session1.call_tool(
                        "propose_memory",
                        arguments={
                            "project_id": project_name,
                            "title": f"E2E test rate limiter upgraded to sliding window ({nonce})",
                            "content": f"Service {nonce} replaced the token bucket with a sliding-window counter at 250 requests per minute.",
                            "memory_type": "architecture",
                            "tags": ["e2e-test", "rate-limit"],
                            "confidence": 0.95,
                            "supersedes": code1,
                            "evidence_summary": "Confirmed by benchmark in E2E test.",
                        },
                    )
                )
                assert superseded["status"] == "superseded"
                assert superseded["persisted"] is True
                code2 = superseded["memory_code"]
                created_codes.append(code2)

        # ── Session 2: Completely fresh MCP client session ──────────────────
        async with stdio_client(_server_params()) as (r2, w2):
            async with ClientSession(r2, w2) as session2:
                await session2.initialize()

                fresh_ctx = _parse_tool_json(
                    await session2.call_tool(
                        "get_relevant_context",
                        arguments={
                            "query": f"rate limiter configuration for service {nonce}",
                            "project_id": project_name,
                            "max_memories": 5,
                        },
                    )
                )
                returned_codes = [m["code"] for m in fresh_ctx["memories"]]
                assert code2 in returned_codes, f"Expected updated decision {code2} in {returned_codes}"
                assert code1 not in returned_codes, f"Superseded memory {code1} should be excluded from {returned_codes}"

                # Nonexistent project should fail safely
                bad_proj = _parse_tool_json(
                    await session2.call_tool(
                        "get_relevant_context",
                        arguments={
                            "query": "anything here",
                            "project_id": "NonExistentSecretProject-999",
                        },
                    )
                )
                assert "error" in bad_proj
                assert bad_proj["result_count"] == 0

    finally:
        # Clean up test memories created during E2E test
        if created_codes:
            async with httpx.AsyncClient(timeout=10) as client:
                for code in reversed(created_codes):
                    await client.delete(f"{api_url}/api/v1/memories/{code}", headers=headers)
