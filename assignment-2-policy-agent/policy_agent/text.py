"""Shared sentence splitting for retrieval and extractive answers."""

from __future__ import annotations

import re

SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9\"'(\[])")
ABBREV_RE = re.compile(
    r"\b(?:U\.S|U\.K|E\.U|e\.g|i\.e|vs|Mr|Mrs|Ms|Dr|Inc|Ltd|Corp|No|Sec|Art|Fig)\."
    r"|\b[A-Z]\.",
)
DOT_PLACEHOLDER = "\x00"


def split_sentences(text: str) -> list[str]:
    # Markdown tables tend to have no sentence punctuation, which would otherwise
    # glue the table to the paragraph that follows it. Drop table rows outright.
    lines = [
        line for line in text.splitlines() if not line.strip().startswith("|")
    ]
    normalized = " ".join(" ".join(lines).split())
    if not normalized:
        return []
    masked = ABBREV_RE.sub(
        lambda match: match.group(0).replace(".", DOT_PLACEHOLDER), normalized
    )
    return [
        part.replace(DOT_PLACEHOLDER, ".").strip()
        for part in SENTENCE_SPLIT_RE.split(masked)
        if len(part.strip()) >= 40 and "|" not in part
    ]
