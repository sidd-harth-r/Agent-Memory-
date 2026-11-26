"""Text utilities used by classification, duplicate and conflict detection. Pure functions."""
from __future__ import annotations

import re

STOP = set(
    "a an and are as at be by did do does for from has have how i in is it its of on or our should that the this to "
    "was were what when where which who why with we you used use uses using into than then there these those can will "
    "not no all any each other such only own same so too very just also may might must".split()
)

_word = re.compile(r"[a-z0-9][a-z0-9_.+-]*", re.I)


def tokens(text: str) -> list[str]:
    return [w.lower().strip(".-") for w in _word.findall(text) if w.lower().strip(".-") and w.lower() not in STOP and len(w) > 1]


def token_set(text: str) -> set[str]:
    return set(tokens(text))


def jaccard(a: set[str], b: set[str]) -> float:
    if not a and not b:
        return 1.0
    return len(a & b) / len(a | b)


def containment(a: set[str], b: set[str]) -> float:
    """Share of the smaller set contained in the larger — robust to one text being an extended version."""
    if not a or not b:
        return 0.0
    small, large = (a, b) if len(a) <= len(b) else (b, a)
    return len(small & large) / len(small)


_value_patterns = [
    re.compile(r"\b[a-z_]+\s*=\s*[\w.]+", re.I),  # m = 16, lists = 100
    re.compile(r"\b\d+(?:\.\d+)?\s*(?:ms|s|gb|mb|kb|%|days?|hours?|minutes?)\b", re.I),  # 150 ms, 2 GB
    re.compile(r"\bv?\d+(?:\.\d+)+\b"),  # versions 15.2
    re.compile(r"\b[A-Z][A-Za-z]*[A-Z][A-Za-z0-9]*\b"),  # CamelCase / acronyms: HNSW, IVFFlat, PostgreSQL
    re.compile(r"\b[A-Za-z]+\s?\d+\b"),  # PostgreSQL 15, pg16
]


def value_tokens(text: str) -> set[str]:
    """Concrete values a statement commits to (numbers with units, settings, product names/versions)."""
    out: set[str] = set()
    for p in _value_patterns:
        for m in p.findall(text):
            out.add(re.sub(r"\s+", "", m.lower()))
    return out


NEGATIONS = re.compile(r"\b(not|never|no longer|don't|do not|must not|isn't|aren't|avoid|instead of)\b", re.I)


def has_negation(text: str) -> bool:
    return bool(NEGATIONS.search(text))
