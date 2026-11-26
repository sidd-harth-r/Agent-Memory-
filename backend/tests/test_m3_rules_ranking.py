"""Milestone 3 unit tests: pure engine rules and the ranking function (no database, no model)."""
from datetime import datetime, timedelta, timezone

import pytest

from app.engine import rules
from app.engine.ranking import Candidate, access_frequency, normalize_weights, precision_at_k, rank, recall_at_k, recency, reciprocal_rank

NOW = datetime(2026, 11, 13, tzinfo=timezone.utc)


# ─── validation ──────────────────────────────────────────────────────────────
def test_validation_accepts_normal_memory():
    assert rules.validate("Vector index: pgvector HNSW", "Use HNSW with m = 16 and ef_construction = 64 for memory_embeddings.").ok


@pytest.mark.parametrize("content", [
    "Staging key is sk-live-abcdefghijklmnopqrstuvwxyz123456 for the embedding provider",
    "The database password: hunter2hunter2 must be rotated monthly",
    "-----BEGIN RSA PRIVATE KEY----- MIIEow... keep this safe for deploys",
])
def test_validation_rejects_secrets(content):
    v = rules.validate("Deployment credentials", content)
    assert not v.ok and "secret" in " ".join(v.reasons)


def test_validation_rejects_too_short():
    v = rules.validate("Hi", "too short")
    assert not v.ok and len(v.reasons) >= 2


# ─── classification and scoring ──────────────────────────────────────────────
def test_classifier():
    assert rules.classify("Bug: JWT refresh fails with 401", "Symptom: refresh returns 401. Root cause: leeway. Fix: leeway=45.")[0] == "bug_fix"
    assert rules.classify("Database architecture", "PostgreSQL stores records; pgvector stores embeddings; MongoDB stores traces.")[0] == "architecture"
    assert rules.classify("Survey of memory systems", "Evaluation found that adaptive ranking improved MRR in the benchmark.")[0] == "research"


def test_importance_boost_and_dampen():
    base = 0.6
    plain, _ = rules.score_importance(base, "Run migrations", "Run alembic upgrade head before starting the API.", [])
    critical, _ = rules.score_importance(base, "Run migrations", "Critical: always run alembic upgrade head in production before starting the API.", [])
    temp, _ = rules.score_importance(base, "Run migrations", "Temporary for now: run alembic upgrade head during the spike.", ["temporary"])
    assert critical > plain > temp


def test_confidence_evidence_vs_hedging():
    sure, _ = rules.score_confidence("Fix", "Verified: tests/auth/test_refresh.py reproduces the 401 and passes after setting leeway = 45.", agent_type="Testing")
    unsure, _ = rules.score_confidence("Fix", "Maybe the 401 is caused by clock skew, not sure, I think leeway might help.", agent_type=None)
    assert sure > 0.8 > unsure


def test_provided_confidence_is_capped_by_evidence():
    assert rules.effective(None, 0.6) == 0.6
    assert rules.effective(0.99, 0.6) == 0.75  # a claim can exceed the computed score by at most 0.15
    assert rules.effective(0.4, 0.6) == 0.4


# ─── duplicate / conflict ────────────────────────────────────────────────────
def test_duplicate_requires_lexical_confirmation():
    a = ("Database architecture", "PostgreSQL stores structured records and pgvector stores embeddings; MongoDB stores traces.")
    b = ("Storage design", "Relational rows live in Postgres while vectors sit in the pgvector extension and event logs in Mongo.")
    v = rules.duplicate_verdict(0.95, *a, *b, sim_threshold=0.92, lexical_threshold=0.55)
    assert not v.is_duplicate and "worded differently" in v.reason
    same = rules.duplicate_verdict(0.97, *a, a[0], a[1] + " ", sim_threshold=0.92, lexical_threshold=0.55)
    assert same.is_duplicate


def test_duplicate_with_new_values_is_not_merged():
    v = rules.duplicate_verdict(0.97, "Retry policy", "Retry HTTP 429 up to 5 times with base 250 ms.", "Retry policy", "Retry HTTP 429 up to 4 times with base 250 ms.", sim_threshold=0.92, lexical_threshold=0.55)
    assert not v.is_duplicate and "new values" in v.reason


def test_conflict_on_different_values():
    old = "Vector index: pgvector IVFFlat with lists = 100. Rebuild nightly."
    new = "Vector index: pgvector HNSW with m = 16 and ef_construction = 64."
    v = rules.conflict_verdict(0.86, new, old, sim_threshold=0.72)
    assert v.is_conflict and "different values" in v.reason
    assert not rules.conflict_verdict(0.5, new, old, sim_threshold=0.72).is_conflict


def test_supersede_margin():
    assert rules.may_supersede(0.80, 0.83, 0.05)
    assert not rules.may_supersede(0.70, 0.83, 0.05)


# ─── ranking ─────────────────────────────────────────────────────────────────
def test_normalize_weights():
    w = normalize_weights({"similarity": 2, "importance": 1, "recency": 1, "confidence": 0, "access": 0})
    assert w["similarity"] == pytest.approx(0.5) and sum(w.values()) == pytest.approx(1)


def test_recency_half_life():
    assert recency(NOW, NOW, 21) == 1
    assert recency(NOW - timedelta(days=21), NOW, 21) == pytest.approx(0.5)


def test_access_frequency_saturates_and_is_candidate_independent():
    assert access_frequency(0) == 0
    assert access_frequency(1) < 0.1  # one retrieval is a weak signal
    assert access_frequency(10) == pytest.approx(1 - 2.718281828 ** -1, rel=1e-3)
    assert access_frequency(50) > 0.99 and access_frequency(50) < 1


def _c(code, sim, imp=0.5, conf=0.5, days=0, access=0, status="active", by=None):
    return Candidate(memory_id=code, code=code, status=status, similarity=sim, importance=imp, confidence=conf, updated_at=NOW - timedelta(days=days), access_count=access, replaced_by=by)


def test_rank_filters_lifecycle_and_keeps_baseline():
    old = _c("M-0087", 0.90, imp=0.8, conf=0.78, days=15, status="superseded", by="M-0142")
    new = _c("M-0142", 0.85, imp=0.9, conf=0.9, days=1)
    other = _c("M-0118", 0.70)
    out = rank([old, new, other], {"similarity": 0.45, "importance": 0.2, "recency": 0.15, "confidence": 0.12, "access": 0.08}, now=NOW, half_life_days=21, top_k=2)
    assert [c.code for c in out] == ["M-0142", "M-0118", "M-0087"]
    assert old.baseline_rank == 1 and old.filtered_reason == "Superseded by M-0142" and old.adaptive_rank == 0
    assert new.selected and other.selected and not old.selected


def test_importance_can_reorder_close_similarity():
    a = _c("A", 0.80, imp=0.3, conf=0.5, days=30)
    b = _c("B", 0.78, imp=0.95, conf=0.9, days=1, access=10)
    c = _c("C", 0.55)  # a realistic candidate pool, so similarity is normalised over a real spread
    out = rank([a, b, c], {"similarity": 0.45, "importance": 0.2, "recency": 0.15, "confidence": 0.12, "access": 0.08}, now=NOW, half_life_days=21, top_k=1)
    assert a.baseline_rank == 1 and out[0].code == "B"


def test_similarity_only_weights_reproduce_baseline_order():
    cs = [_c("A", 0.9, imp=0.1), _c("B", 0.8, imp=0.9), _c("C", 0.7, imp=0.5)]
    out = rank(cs, {"similarity": 1, "importance": 0, "recency": 0, "confidence": 0, "access": 0}, now=NOW, half_life_days=21, top_k=3)
    assert [c.code for c in out] == ["A", "B", "C"] and all(c.adaptive_rank == c.baseline_rank for c in out)


def test_metrics():
    ranked = ["x", "a", "y", "b"]
    assert precision_at_k(ranked, {"a", "b"}, 2) == 0.5
    assert recall_at_k(ranked, {"a", "b"}, 2) == 0.5
    assert reciprocal_rank(ranked, {"a", "b"}) == 0.5
