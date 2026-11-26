"""AgentMemory API — modular monolith entry point."""
import logging
import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import agents, auth, memories, observability, projects, search, settings_routes, system, users
from app.config import settings
from app.core import errors

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")


def create_app() -> FastAPI:
    app = FastAPI(title=settings.app_name, version="0.4.0", docs_url="/docs", openapi_url=f"{settings.api_prefix}/openapi.json")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_origin_regex=settings.cors_origin_regex or None,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )
    errors.install(app)
    # search is registered before memories so POST /memories/search is not captured by /memories/{ref}
    for r in (auth.router, users.router, projects.router, agents.router, search.router, memories.router, observability.router, settings_routes.router, system.router):
        app.include_router(r, prefix=settings.api_prefix)

    @app.on_event("startup")
    def _warm_embeddings() -> None:
        if not os.environ.get("AGENTMEMORY_TESTING"):
            from app.engine.embeddings import warm_up

            warm_up()

    return app


app = create_app()
