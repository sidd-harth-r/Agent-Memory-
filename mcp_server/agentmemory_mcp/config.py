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


def get_settings() -> MCPSettings:
    return MCPSettings()  # type: ignore[call-arg]
