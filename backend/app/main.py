"""AgentMemory API — modular monolith entry point."""
from contextlib import asynccontextmanager
import logging
import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import agents, auth, memories, observability, projects, search, settings_routes, system, tokens, users
from app.config import settings
from app.core import errors
from app.database.session import close_connections

logging.basicConfig(
    level=getattr(logging, settings.log_level.upper(), logging.INFO),
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
log = logging.getLogger("agentmemory.main")


@asynccontextmanager
async def _lifespan(_: FastAPI):
    if not os.environ.get("AGENTMEMORY_TESTING"):
        from app.engine.embeddings import warm_up

        warm_up()
    yield
    log.info("Shutting down AgentMemory API and closing database connections...")
    close_connections()


def create_app() -> FastAPI:
    app = FastAPI(
        title=settings.app_name,
        version="0.5.0",
        docs_url="/docs" if settings.expose_docs else None,
        redoc_url="/redoc" if settings.expose_docs else None,
        openapi_url=f"{settings.api_prefix}/openapi.json" if settings.expose_docs else None,
        lifespan=_lifespan,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_origin_regex=settings.cors_origin_regex or None,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )
    errors.install(app)

    @app.get("/health", tags=["system"])
    def liveness():
        return {"status": "ok", "service": "agentmemory-api"}

    # search is registered before memories so POST /memories/search is not captured by /memories/{ref}
    for r in (auth.router, tokens.router, users.router, projects.router, agents.router, search.router, memories.router, observability.router, settings_routes.router, system.router):
        app.include_router(r, prefix=settings.api_prefix)

    return app


app = create_app()
