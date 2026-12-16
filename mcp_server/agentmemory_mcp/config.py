"""Configuration for the AgentMemory MCP server. All tunables live here; modules import `config`, never env vars directly."""
from __future__ import annotations

from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

MCP_SERVER_DIR = Path(__file__).resolve().parent.parent


class MCPSettings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="AGENTMEMORY_",
        env_file=str(MCP_SERVER_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    api_url: str = Field(
        default="http://127.0.0.1:8000",
        description="Base URL of the AgentMemory FastAPI backend",
    )
    api_token: str = Field(
        default="",
        description="JWT Bearer token for authenticating with the backend",
    )
    agent_id: str = Field(
        default="",
        description="Optional registered Agent UUID in AgentMemory for attribution and permission enforcement",
    )
    default_project: str = Field(
        default="",
        description="Optional default project UUID or exact name when project_id is omitted",
    )
    require_project_id: bool = Field(
        default=True,
        description="Require project_id (or default_project) on retrieval/search tools instead of searching across all projects",
    )
    api_prefix: str = Field(
        default="/api/v1",
        description="API route prefix on the backend",
    )
    timeout: int = Field(
        default=20,
        ge=1,
        le=120,
        description="HTTP request timeout in seconds",
    )
    log_level: str = Field(
        default="INFO",
        description="Logging level",
    )
    default_top_k: int = Field(
        default=8,
        ge=1,
        le=20,
        description="Default number of memories returned by get_relevant_context",
    )
    search_top_k: int = Field(
        default=5,
        ge=1,
        le=20,
        description="Default number of memories returned by search_memories",
    )
    max_content_chars: int = Field(
        default=1500,
        ge=200,
        le=8000,
        description="Maximum characters per returned memory content to keep IDE context bounded",
    )

    # ── Transport & Remote Streamable HTTP settings ─────────────────────────
    mcp_transport: str = Field(
        default="stdio",
        description="MCP transport mode: 'stdio' (local IDE child process) or 'streamable-http' (remote HTTP/HTTPS)",
    )
    mcp_host: str = Field(
        default="127.0.0.1",
        description="Bind host for streamable-http transport (use 0.0.0.0 inside Docker)",
    )
    mcp_port: int = Field(
        default=8765,
        ge=1,
        le=65535,
        description="Bind port for streamable-http transport",
    )
    mcp_path: str = Field(
        default="/mcp",
        description="HTTP endpoint path for Streamable HTTP MCP requests",
    )
    mcp_stateless_http: bool = Field(
        default=False,
        description="Run Streamable HTTP in stateless mode (no server-side MCP session state)",
    )
    mcp_require_auth: bool = Field(
        default=True,
        description="Require Authorization: Bearer <token> on incoming Streamable HTTP requests",
    )
    mcp_allow_env_token_fallback: bool = Field(
        default=False,
        description="Dev-only: fall back to AGENTMEMORY_API_TOKEN when HTTP request omits Authorization header",
    )
    mcp_dns_rebinding_protection: bool = Field(
        default=True,
        description="Enable MCP SDK Host/Origin header validation for streamable-http",
    )
    mcp_allowed_hosts: str = Field(
        default="localhost:*,127.0.0.1:*,mcp_server:*",
        description="Comma-separated Host header patterns allowed by DNS rebinding protection",
    )
    mcp_allowed_origins: str = Field(
        default="",
        description="Comma-separated Origin header patterns allowed by DNS rebinding protection",
    )
    project_cache_ttl: int = Field(
        default=60,
        ge=0,
        le=3600,
        description="Per-user project name->UUID cache TTL in seconds (0 disables caching)",
    )

    @property
    def allowed_hosts_list(self) -> list[str]:
        return [h.strip() for h in self.mcp_allowed_hosts.split(",") if h.strip()]

    @property
    def allowed_origins_list(self) -> list[str]:
        return [o.strip() for o in self.mcp_allowed_origins.split(",") if o.strip()]


def get_settings() -> MCPSettings:
    return MCPSettings()  # type: ignore[call-arg]
