from fastapi import APIRouter

from app.api.deps import DB, CurrentUser
from app.engine import retrieval
from app.schemas.api import SearchRequest, SearchResponse

router = APIRouter(prefix="/memories", tags=["search"])


@router.post("/search", response_model=SearchResponse)
def search(body: SearchRequest, user: CurrentUser, db: DB):
    """Semantic retrieval with adaptive ranking. Every candidate carries its baseline (vector-only) rank too."""
    return retrieval.search(db, user, body)
