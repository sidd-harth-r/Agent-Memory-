"""Engine decision rules: validation, classification, importance/confidence scoring, duplicate and conflict tests.

Every function here is pure (no database, no model) so it can be unit tested and tuned in isolation.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field

from app.engine import text as T

# ─── Validation ──────────────────────────────────────────────────────────────
SECRET_PATTERNS = [
    (re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"), "a private key"),
    (re.compile(r"\b(?:sk|pk|rk)[-_](?:live|test|proj)?[-_]?[A-Za-z0-9]{20,}\b"), "an API key"),
    (re.compile(r"\bAKIA[0-9A-Z]{16}\b"), "an AWS access key"),
    (re.compile(r"\bgh[pousr]_[A-Za-z0-9]{30,}\b"), "a GitHub token"),
    (re.compile(r"\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b"), "a JWT"),
    (re.compile(r"(?i)\b(?:password|passwd|secret|api[_-]?key|token)\s*[:=]\s*\S{6,}"), "a credential assignment"),
]


@dataclass
class ValidationResult:
    ok: bool
    reasons: list[str] = field(default_factory=list)


def validate(title: str, content: str) -> ValidationResult:
    reasons: list[str] = []
    t, c = title.strip(), content.strip()
    if len(t) < 6:
        reasons.append("Title must be at least 6 characters.")
    if len(c) < 20:
        reasons.append("Content must be at least 20 characters so it can be embedded meaningfully.")
    if len(T.tokens(c)) < 3:
        reasons.append("Content has too few meaningful words.")
    for pattern, what in SECRET_PATTERNS:
        if pattern.search(t) or pattern.search(c):
            reasons.append(f"Content appears to contain {what}; secrets are never stored as memories.")
            break
    return ValidationResult(ok=not reasons, reasons=reasons)


# ─── Classification ──────────────────────────────────────────────────────────
TYPE_KEYWORDS: dict[str, list[str]] = {
    "bug_fix": ["bug", "error", "fails", "failed", "crash", "exception", "symptom", "root cause", "regression", "fix:", "fixed", "401", "500", "flaky"],
    "architecture": ["architecture", "database", "schema", "index", "pgvector", "postgresql", "mongodb", "service", "component", "stored in", "storage", "layer", "hnsw"],
    "decision": ["decided", "decision", "we will", "must", "policy", "rule", "chosen", "choose", "budget", "default", "versioned", "agreed"],
    "procedure": ["run ", "steps", "how to", "install", "configure", "command", "first,", "then ", "docker compose", "migrate", "migration", "retry"],
    "research": ["evaluation", "benchmark", "measured", "precision", "recall", "mrr", "experiment", "survey", "outperform", "found that", "study"],
    "preference": ["prefer", "i like", "personal", "routine", "habit", "my "],
}


def classify(title: str, content: str) -> tuple[str, float]:
    """Keyword classifier. Returns (type_code, confidence of the classification)."""
    text = f"{title}\n{content}".lower()
    scores = {t: sum(text.count(k) for k in kws) + (2 if any(k in title.lower() for k in kws) else 0) for t, kws in TYPE_KEYWORDS.items()}
    best = max(scores, key=lambda k: scores[k])
    total = sum(scores.values())
    if scores[best] == 0:
        return "decision", 0.3
    return best, round(scores[best] / total, 2)


# ─── Importance ──────────────────────────────────────────────────────────────
BOOST = re.compile(r"\b(critical|security|must|always|never|breaking|production|outage|data loss|required)\b", re.I)
DAMPEN = re.compile(r"\b(temporary|temporarily|for now|spike|tmp|scratch|one-off|maybe later)\b", re.I)


def score_importance(base_importance: float, title: str, content: str, tags: list[str]) -> tuple[float, dict]:
    text = f"{title}\n{content}"
    boost = min(0.15, 0.05 * len(BOOST.findall(text)))
    dampen = min(0.25, 0.12 * len(DAMPEN.findall(text) + [t for t in tags if t.lower() in {"temporary", "tmp", "spike"}]))
    specificity = min(0.05, 0.01 * len(T.value_tokens(content)))
    score = max(0.05, min(0.99, base_importance + boost - dampen + specificity))
    return round(score, 3), {"base": base_importance, "boost": boost, "dampen": dampen, "specificity": specificity}


# ─── Confidence ──────────────────────────────────────────────────────────────
HEDGES = re.compile(r"\b(maybe|might|probably|possibly|perhaps|i think|not sure|unclear|guess|seems|tentative|proposal)\b", re.I)
EVIDENCE = re.compile(r"\b(verified|confirmed|tested|test_\w+|measured|reproduced|regression test|benchmark|logs? show|because)\b|[\w/]+\.(py|ts|tsx|yml|yaml|sql|json)\b", re.I)


def score_confidence(title: str, content: str, *, agent_type: str | None, corroborated: bool = False) -> tuple[float, dict]:
    text = f"{title}\n{content}"
    hedges = len(HEDGES.findall(text))
    evidence = len(EVIDENCE.findall(text))
    specificity = len(T.value_tokens(content))
    base = 0.70
    source_adj = {"Testing": 0.06, "Research": 0.02, "Coding": 0.04, "Review": 0.03}.get(agent_type or "", 0.0)
    score = base + source_adj + min(0.15, 0.04 * evidence) + min(0.06, 0.01 * specificity) - min(0.30, 0.10 * hedges) + (0.03 if corroborated else 0)
    score = max(0.05, min(0.98, score))
    return round(score, 3), {"base": base, "source": source_adj, "evidence": evidence, "hedges": hedges, "specificity": specificity}


def effective(provided: float | None, computed: float) -> float:
    """A provided score is honoured but cannot exceed the computed score by more than 0.15 (claims need support)."""
    if provided is None:
        return computed
    return round(min(provided, computed + 0.15), 3)


# ─── Duplicate and conflict tests ────────────────────────────────────────────
@dataclass
class DuplicateVerdict:
    is_duplicate: bool
    lexical: float
    reason: str


def duplicate_verdict(similarity: float, cand_title: str, cand_content: str, ex_title: str, ex_content: str, *, sim_threshold: float, lexical_threshold: float) -> DuplicateVerdict:
    """Vector similarity nominates; lexical containment must confirm. Never merge on vectors alone."""
    a, b = T.token_set(f"{cand_title} {cand_content}"), T.token_set(f"{ex_title} {ex_content}")
    lex = T.containment(a, b)
    if similarity < sim_threshold:
        return DuplicateVerdict(False, lex, "similarity below duplicate threshold")
    if lex < lexical_threshold:
        return DuplicateVerdict(False, lex, "semantically close but worded differently; kept as related")
    # Only numeric commitments (settings, quantities, versions) block a merge; an extra acronym or name does not.
    new_values = {v for v in T.value_tokens(cand_content) - T.value_tokens(ex_content) if any(ch.isdigit() for ch in v)}
    if new_values:
        return DuplicateVerdict(False, lex, f"near-identical wording but new values: {', '.join(sorted(new_values)[:4])}")
    return DuplicateVerdict(True, lex, f"cosine {similarity:.2f} and {lex:.0%} word overlap")


@dataclass
class ConflictVerdict:
    is_conflict: bool
    reason: str


def conflict_verdict(similarity: float, cand_text: str, ex_text: str, *, sim_threshold: float) -> ConflictVerdict:
    """Two statements about the same subject that commit to different values, or where one negates the other."""
    if similarity < sim_threshold:
        return ConflictVerdict(False, "")
    subj = T.jaccard(T.token_set(cand_text), T.token_set(ex_text))
    va, vb = T.value_tokens(cand_text), T.value_tokens(ex_text)
    only_a, only_b = va - vb, vb - va
    if subj >= 0.18 and only_a and only_b:
        return ConflictVerdict(True, f"Same subject with different values: new {', '.join(sorted(only_a)[:3])} vs existing {', '.join(sorted(only_b)[:3])}.")
    if similarity >= 0.85 and T.has_negation(cand_text) != T.has_negation(ex_text):
        return ConflictVerdict(True, "One statement negates the other.")
    return ConflictVerdict(False, "")


def may_supersede(new_conf: float, old_conf: float, margin: float) -> bool:
    return new_conf >= old_conf - margin
