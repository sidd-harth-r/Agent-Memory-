"""Adaptive ranking (PRD FR-06) and the vector-only baseline. Pure functions over candidate factors.

FinalScore = w1·Similarity + w2·Importance + w3·Recency + w4·Confidence + w5·AccessFrequency
All factors are normalised to [0, 1]; weights are normalised to sum to 1.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from datetime import datetime

FACTORS = ("similarity", "importance", "recency", "confidence", "access")
RETRIEVABLE = {"active", "updated"}
FILTER_REASONS = {
    "superseded": "Superseded by {by}",
    "consolidated": "Consolidated into {by}",
    "decayed": "Decayed below the retention threshold",
}


def normalize_weights(w: dict[str, float]) -> dict[str, float]:
    total = sum(max(0.0, w.get(f, 0.0)) for f in FACTORS)
    if total <= 0:
        return {f: 1 / len(FACTORS) for f in FACTORS}
    return {f: max(0.0, w.get(f, 0.0)) / total for f in FACTORS}


def recency(updated_at: datetime, now: datetime, half_life_days: float) -> float:
    age_days = max(0.0, (now - updated_at).total_seconds() / 86400)
    return 0.5 ** (age_days / half_life_days)


ACCESS_SCALE = 10.0


def access_frequency(count: int, scale: float = ACCESS_SCALE) -> float:
    """Saturating 0–1 score: 1 − e^(−n/scale). Independent of the other candidates, so one prior retrieval
    cannot outweigh a large similarity gap (per-query min-max normalisation made a single access worth 1.0)."""
    return 1.0 - math.exp(-max(0, count) / scale)


def clamp01(x: float) -> float:
    return max(0.0, min(1.0, x))


@dataclass
class Candidate:
    memory_id: str
    code: str
    status: str
    similarity: float
    importance: float
    confidence: float
    updated_at: datetime
    access_count: int
    replaced_by: str | None = None
    scores: dict[str, float] = field(default_factory=dict)
    final_score: float = 0.0
    baseline_rank: int = 0
    adaptive_rank: int = 0
    selected: bool = False
    filtered_reason: str | None = None


def rank(candidates: list[Candidate], weights: dict[str, float], *, now: datetime, half_life_days: float, top_k: int) -> list[Candidate]:
    """Returns candidates ordered: adaptive-ranked retrievable ones first, then lifecycle-filtered ones.
    baseline_rank is the pure similarity order over every candidate (what a plain vector store returns)."""
    w = normalize_weights(weights)
    for i, c in enumerate(sorted(candidates, key=lambda c: c.similarity, reverse=True)):
        c.baseline_rank = i + 1
    # Similarity is min-max normalised within the candidate set (PRD FR-06: normalised inputs). Small embedding models
    # compress cosine into a narrow band (bge-small: ~0.5–0.8), which would otherwise let importance/recency swamp it.
    sims = [c.similarity for c in candidates]
    lo, hi = (min(sims), max(sims)) if sims else (0.0, 1.0)
    span = hi - lo
    for c in candidates:
        c.scores = {
            "similarity": (c.similarity - lo) / span if span > 1e-6 else 1.0,
            "importance": clamp01(c.importance),
            "recency": recency(c.updated_at, now, half_life_days),
            "confidence": clamp01(c.confidence),
            "access": access_frequency(c.access_count),
        }
        if c.status not in RETRIEVABLE:
            tmpl = FILTER_REASONS.get(c.status, "Not retrievable ({status})")
            c.filtered_reason = tmpl.format(by=c.replaced_by or "a newer memory", status=c.status)
            c.final_score = 0.0
        else:
            c.final_score = sum(w[f] * c.scores[f] for f in FACTORS)
    live = sorted((c for c in candidates if not c.filtered_reason), key=lambda c: (c.final_score, c.similarity), reverse=True)
    for i, c in enumerate(live):
        c.adaptive_rank = i + 1
        c.selected = i < top_k
    dead = sorted((c for c in candidates if c.filtered_reason), key=lambda c: c.baseline_rank)
    return live + dead


# ─── Evaluation metrics (PRD §10.1) ──────────────────────────────────────────
def precision_at_k(ranked: list[str], relevant: set[str], k: int) -> float:
    return sum(1 for x in ranked[:k] if x in relevant) / k if k else 0.0


def recall_at_k(ranked: list[str], relevant: set[str], k: int) -> float:
    return sum(1 for x in ranked[:k] if x in relevant) / len(relevant) if relevant else 0.0


def reciprocal_rank(ranked: list[str], relevant: set[str]) -> float:
    for i, x in enumerate(ranked):
        if x in relevant:
            return 1 / (i + 1)
    return 0.0
