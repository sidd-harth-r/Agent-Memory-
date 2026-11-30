#!/usr/bin/env python3
"""Entry point for running the AgentMemory MCP server.

This script is intended to be called by IDE MCP configurations:
    python run_server.py

It runs the server on stdio transport so the IDE can communicate
with it as a child process.
"""
import sys
from pathlib import Path

# Ensure the mcp_server package is on the path
sys.path.insert(0, str(Path(__file__).resolve().parent))

from agentmemory_mcp.server import main

if __name__ == "__main__":
    main()
