#!/usr/bin/env python3
"""Entry point for running the AgentMemory MCP server.

Supports both transports:
    python run_server.py                              # default: stdio (or AGENTMEMORY_MCP_TRANSPORT)
    python run_server.py --transport stdio            # local IDE child process
    python run_server.py --transport streamable-http  # remote HTTP/HTTPS server
"""
import argparse
import sys
from pathlib import Path

# Ensure the mcp_server package is on the path
sys.path.insert(0, str(Path(__file__).resolve().parent))

from agentmemory_mcp.server import main

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="AgentMemory MCP Server")
    parser.add_argument("--transport", choices=["stdio", "streamable-http"], default=None, help="Transport mode")
    parser.add_argument("--host", default=None, help="Bind host for streamable-http")
    parser.add_argument("--port", type=int, default=None, help="Bind port for streamable-http")
    args = parser.parse_args()
    main(transport=args.transport, host=args.host, port=args.port)
