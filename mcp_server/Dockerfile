FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    && rm -rf /var/lib/apt/lists/*

COPY pyproject.toml .
COPY agentmemory_mcp ./agentmemory_mcp
COPY run_server.py .

RUN pip install --no-cache-dir .

RUN useradd -m -u 10002 mcpuser \
    && chown -R mcpuser:mcpuser /app

USER mcpuser

EXPOSE 8765

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD curl -fsS http://127.0.0.1:8765/health || exit 1

CMD ["python", "run_server.py", "--transport", "streamable-http", "--host", "0.0.0.0", "--port", "8765"]
