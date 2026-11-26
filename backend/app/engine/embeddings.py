"""Embedding service — the only module that knows which model produces vectors.

Model name and dimensions come from settings (EMBEDDING_MODEL, EMBEDDING_DIMENSIONS). The model is loaded
lazily once per process. Vectors are L2-normalised so cosine similarity = 1 - pgvector cosine distance.
BGE models recommend an instruction prefix for retrieval *queries* (not for stored passages).
"""
from __future__ import annotations

import hashlib
import logging
import os
import re
import threading
from dataclasses import dataclass

from app.config import settings

log = logging.getLogger("agentmemory.embeddings")

QUERY_INSTRUCTION = "Represent this sentence for searching relevant passages: "

_model = None
_model_lock = threading.Lock()
_load_error: str | None = None


@dataclass(frozen=True)
class EmbeddingInfo:
    model_name: str
    model_revision: str
    dimensions: int


def _load():
    global _model, _load_error
    if _model is not None:
        return _model
    with _model_lock:
        if _model is None:
            try:
                import torch
                from sentence_transformers import SentenceTransformer

                torch.set_num_threads(int(os.environ.get("OMP_NUM_THREADS", "2")))
                m = SentenceTransformer(settings.embedding_model, device="cpu")
                dim = m.get_sentence_embedding_dimension()
                if dim != settings.embedding_dimensions:
                    raise RuntimeError(f"Model produces {dim} dimensions but EMBEDDING_DIMENSIONS={settings.embedding_dimensions}")
                _model = m
                _load_error = None
                log.info("Loaded embedding model %s (%d dims)", settings.embedding_model, dim)
            except Exception as e:  # noqa: BLE001
                _load_error = f"{type(e).__name__}: {e}"
                raise
    return _model


def info() -> EmbeddingInfo:
    import sentence_transformers

    return EmbeddingInfo(settings.embedding_model, f"sentence-transformers {sentence_transformers.__version__}", settings.embedding_dimensions)


def embed_passages(texts: list[str]) -> list[list[float]]:
    vecs = _load().encode(texts, normalize_embeddings=True, batch_size=32, show_progress_bar=False)
    return [v.tolist() for v in vecs]


def embed_passage(text: str) -> list[float]:
    return embed_passages([text])[0]


def embed_query(query: str) -> list[float]:
    return _load().encode([QUERY_INSTRUCTION + query], normalize_embeddings=True, show_progress_bar=False)[0].tolist()


def passage_text(title: str, content: str) -> str:
    return f"{title.strip()}\n\n{content.strip()}"


def content_hash(title: str, content: str) -> str:
    norm = re.sub(r"\s+", " ", f"{title}\n{content}".strip().lower())
    return hashlib.sha256(norm.encode("utf-8")).hexdigest()


def embedding_status() -> dict:
    if _model is not None:
        return {"status": "ok", "latencyMs": 0, "detail": f"{settings.embedding_dimensions} dimensions, CPU"}
    if _load_error:
        return {"status": "down", "latencyMs": 0, "detail": _load_error}
    return {"status": "loading", "latencyMs": 0, "detail": "Loads on first use"}


def warm_up() -> None:
    """Load the model in the background at startup so the first request is not slow."""
    threading.Thread(target=lambda: _safe_load(), daemon=True).start()


def _safe_load() -> None:
    try:
        _load()
    except Exception:  # noqa: BLE001
        log.exception("Embedding model failed to load")
