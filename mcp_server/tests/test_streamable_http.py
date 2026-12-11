"""Tests for remote Streamable HTTP MCP transport and per-user token pass-through."""
from __future__ import annotations

from unittest.mock import AsyncMock, patch

import httpx
import pytest

from agentmemory_mcp import server
from agentmemory_mcp.backend_client import (
    get_effective_agent_id,
    get_effective_token,
    reset_request_auth,
    set_request_auth,
)


@pytest.fixture(autouse=True)
def _clean_cache():
    server._invalidate_project_cache()
    yield
    server._invalidate_project_cache()


class TestStreamableHTTPAuth:
    @pytest.mark.asyncio
    async def test_health_endpoint_unauthenticated(self):
        app = server.create_http_app()
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            base_url="http://localhost:8765",
        ) as client:
            resp = await client.get("/health")
        assert resp.status_code == 200
        body = resp.json()
        assert body["status"] == "ok"
        assert body["transport"] == "streamable-http"

    @pytest.mark.asyncio
    async def test_mcp_rejects_missing_bearer_token(self):
        app = server.create_http_app()
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            base_url="http://localhost:8765",
        ) as client:
            resp = await client.post(
                "/mcp",
                json={"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}},
                headers={"Accept": "application/json, text/event-stream"},
            )
        assert resp.status_code == 401
        assert "WWW-Authenticate" in resp.headers

    @pytest.mark.asyncio
    async def test_per_user_token_passthrough_and_header_isolation(self):
        seen_headers: list[tuple[str | None, str | None]] = []

        async def _fake_list_projects():
            tok = get_effective_token("")
            aid = get_effective_agent_id(None)
            seen_headers.append((tok, aid))
            if tok == "token-alice":
                return [{"id": "11111111-1111-1111-1111-111111111111", "name": "SharedName"}]
            return [{"id": "22222222-2222-2222-2222-222222222222", "name": "SharedName"}]

        with patch.object(server.backend, "list_projects", side_effect=_fake_list_projects):
            t1 = set_request_auth("token-alice", "agent-a")
            try:
                pid_alice = await server._resolve_project_id("SharedName")
            finally:
                reset_request_auth(t1)

            t2 = set_request_auth("token-bob", "agent-b")
            try:
                pid_bob = await server._resolve_project_id("SharedName")
            finally:
                reset_request_auth(t2)

        assert pid_alice == "11111111-1111-1111-1111-111111111111"
        assert pid_bob == "22222222-2222-2222-2222-222222222222"
        assert seen_headers == [("token-alice", "agent-a"), ("token-bob", "agent-b")]

    @pytest.mark.asyncio
    async def test_streamable_http_tool_discovery_with_bearer_auth(self):
        original_stateless = server.settings.mcp_stateless_http
        server.settings.mcp_stateless_http = True
        try:
            app = server.create_http_app()
            # Run Starlette lifespan so StreamableHTTPSessionManager task group is initialized
            starlette_app = app.app  # type: ignore[attr-defined]
            async with starlette_app.router.lifespan_context(starlette_app):
                async with httpx.AsyncClient(
                    transport=httpx.ASGITransport(app=app),
                    base_url="http://localhost:8765",
                    headers={
                        "Authorization": "Bearer am_pat_testtoken123",
                        "Accept": "application/json, text/event-stream",
                        "Content-Type": "application/json",
                    },
                ) as client:
                    init_resp = await client.post(
                        "/mcp",
                        json={
                            "jsonrpc": "2.0",
                            "id": 1,
                            "method": "initialize",
                            "params": {
                                "protocolVersion": "2025-03-26",
                                "capabilities": {},
                                "clientInfo": {"name": "pytest", "version": "1.0"},
                            },
                        },
                    )
                    assert init_resp.status_code == 200

                    tools_resp = await client.post(
                        "/mcp",
                        json={"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}},
                    )
                    assert tools_resp.status_code == 200
                    body_text = tools_resp.text
                    assert "get_relevant_context" in body_text
                    assert "search_memories" in body_text
                    assert "propose_memory" in body_text
        finally:
            server.settings.mcp_stateless_http = original_stateless

    @pytest.mark.asyncio
    async def test_backend_client_uses_context_token_per_request(self):
        t = set_request_auth("am_pat_user_xyz", "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa")
        try:
            headers = server.backend._build_headers()
            assert headers["Authorization"] == "Bearer am_pat_user_xyz"
            assert get_effective_agent_id(None) == "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
        finally:
            reset_request_auth(t)
