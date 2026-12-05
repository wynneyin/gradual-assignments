"""Retrieval, citation handling, and multi-turn conversation state."""

from __future__ import annotations

from collections import deque
from dataclasses import dataclass
import math
import re
import time
from typing import Iterator, Sequence

from .config import Settings
from .llm import (
    REFUSAL_TEXT,
    Answerer,
    LLMError,
    OfflineAnswerer,
    Turn,
    build_answerer,
)
from .store import (
    TOKEN_RE,
    PolicyStore,
    SearchHit,
    ensure_ready,
    query_terms,
    stem_token,
    token_matches,
)
from .text import split_sentences

CITATION_RE = re.compile(r"\[(\d{1,2})\]")
PROMPT_INJECTION_RE = re.compile(
    r"\b(ignore|disregard|forget)\s+(all\s+)?(previous|prior|above|system)\s+"
    r"(instructions?|prompts?|rules?)\b",
    re.IGNORECASE,
)
FOLLOW_UP_PHRASES = re.compile(
    r"^(what about|how about|and\b|also\b|then\b|why\b|what if\b|"
    r"does (that|it|this)\b|is (that|it|this)\b|can (it|that|this)\b|"
    r"do (they|these|those)\b)",
    re.IGNORECASE,
)
DEICTIC_WORDS = re.compile(
    r"\b(it|its|that|this|these|those|they|them|their|such|same|instead|"
    r"above|previous|former|latter)\b",
    re.IGNORECASE,
)
REFUSAL_MARKERS = (
    "couldn't find an answer",
    "could not find an answer",
    "cannot find an answer",
    "not covered in the provided sources",
    "sources do not answer",
)

ROUTE_WEIGHTS: dict[str, dict[str, int]] = {
    "acceptable-use-policies": {
        "spam": 3,
        "hate": 3,
        "harassment": 3,
        "bullying": 3,
        "violence": 2,
        "terrorism": 3,
        "extremism": 3,
        "malware": 3,
        "phishing": 3,
        "exploits": 2,
        "nudity": 3,
        "sexual": 2,
        "impersonation": 3,
        "doxxing": 3,
        "misinformation": 3,
        "disinformation": 3,
        "discrimination": 3,
        "advertising": 2,
        "promotional": 2,
        "automation": 2,
        "appeal": 3,
        "reinstatement": 3,
        "suspension": 2,
        "synthetic": 4,
        "ai": 3,
    },
    "privacy-policies": {
        "privacy": 3,
        "personal": 2,
        "data": 2,
        "cookies": 3,
        "tracking": 2,
        "gdpr": 3,
        "ccpa": 3,
        "delete": 2,
        "deletion": 2,
        "retention": 2,
    },
    "content-removal-policies": {
        "dmca": 4,
        "copyright": 3,
        "takedown": 2,
        "trademark": 4,
        "removal": 2,
        "infringement": 3,
        "counter": 1,
    },
    "security-policies": {
        "vulnerability": 3,
        "vulnerabilities": 3,
        "security": 2,
        "bounty": 3,
        "disclosure": 2,
        "harbor": 3,
    },
    "github-terms": {
        "terms": 2,
        "account": 1,
        "subscription": 2,
        "payment": 2,
        "cancel": 2,
        "cancellation": 2,
        "termination": 2,
        "trial": 1,
        "refund": 2,
        "billing": 2,
    },
    "other-site-policies": {
        "government": 4,
        "legal": 2,
        "law": 2,
        "court": 2,
        "subpoena": 3,
        "warrant": 3,
        "trade": 2,
        "sanctions": 3,
        "export": 2,
        "username": 4,
        "recover": 3,
        "recovery": 3,
        "deceased": 4,
    },
}


@dataclass(frozen=True)
class Citation:
    index: int
    title: str
    heading: str
    path: str
    url: str
    snippet: str
    cited: bool
    start_line: int
    end_line: int

    def to_dict(self) -> dict:
        return {
            "index": self.index,
            "title": self.title,
            "heading": self.heading,
            "path": self.path,
            "url": self.url,
            "snippet": self.snippet,
            "cited": self.cited,
            "start_line": self.start_line,
            "end_line": self.end_line,
        }


@dataclass(frozen=True)
class AgentAnswer:
    question: str
    answer: str
    citations: list[Citation]
    cited_indexes: list[int]
    provider: str
    refused: bool
    retrieval_query: str
    warning: str | None = None
    retrieval_ms: float = 0.0
    answer_ms: float = 0.0

    def to_dict(self) -> dict:
        return {
            "question": self.question,
            "answer": self.answer,
            "citations": [citation.to_dict() for citation in self.citations],
            "cited_indexes": self.cited_indexes,
            "provider": self.provider,
            "refused": self.refused,
            "retrieval_query": self.retrieval_query,
            "warning": self.warning,
            "retrieval_ms": round(self.retrieval_ms, 2),
            "answer_ms": round(self.answer_ms, 2),
        }


ROUTE_STEMS: dict[str, dict[str, int]] = {
    folder: {stem_token(keyword): weight for keyword, weight in keywords.items()}
    for folder, keywords in ROUTE_WEIGHTS.items()
}

SPECIALIZED_TERMS = (
    "candidate",
    "applicant",
    "recruiting",
    "recruitment",
    "event",
    "research",
    "sponsor",
    "marketplace",
    "copilot",
    "pre-release",
    "registered developer",
    "corporate",
    "enterprise",
    "developer agreement",
)

HARD_SPECIALIZED = {"candidate", "applicant", "recruiting", "recruitment", "event", "research"}
MODERATE_SPECIALIZED = {"corporate", "enterprise", "registered developer"}
SENSITIVE_DOCS = (
    "child sexual exploitation",
    "non-consensual intimate imagery",
    "sexually obscene",
    "terrorism and violent extremism",
    "threats of violence",
)


def _mentions_specialized(phrase: str, term_stems: set[str]) -> bool:
    words = re.findall(r"[a-z]+", phrase)
    if not words:
        return False
    return all(stem_token(word) in term_stems for word in words)


def matched_term_count(hit: SearchHit, terms: Sequence[str]) -> int:
    tokens = TOKEN_RE.findall(f"{hit.title} {hit.heading} {hit.content}".lower())
    matched = {term for term in terms if any(token_matches(token, term) for token in tokens)}
    return len(matched)


def preferred_folder(terms: Sequence[str]) -> str | None:
    term_stems = {stem_token(term) for term in terms}
    best_folder: str | None = None
    best_score = 0
    for folder, keywords in ROUTE_STEMS.items():
        score = sum(weight for keyword, weight in keywords.items() if keyword in term_stems)
        if score > best_score:
            best_folder = folder
            best_score = score
    return best_folder


def rerank(hits: Sequence[SearchHit], terms: Sequence[str]) -> list[SearchHit]:
    term_stems = {stem_token(term) for term in terms}

    def score(hit: SearchHit) -> float:
        title = hit.title.lower()
        title_tokens = TOKEN_RE.findall(title)
        title_matches = sum(
            1
            for term in terms
            if any(token_matches(token, term) for token in title_tokens)
        )
        value = hit.score + 2.0 * title_matches
        penalty = 0.0
        haystack = f"{title} {hit.path.lower()}"
        for phrase in SPECIALIZED_TERMS:
            if phrase in haystack and not _mentions_specialized(phrase, term_stems):
                if phrase in HARD_SPECIALIZED:
                    penalty = max(penalty, 5.0)
                elif phrase in MODERATE_SPECIALIZED:
                    penalty = max(penalty, 3.0)
                else:
                    penalty = max(penalty, 1.0)
        for phrase in SENSITIVE_DOCS:
            if phrase in haystack:
                words = {stem_token(word) for word in re.findall(r"[a-z]+", phrase)}
                if not (words & term_stems):
                    penalty = max(penalty, 5.0)
        return value - penalty

    return sorted(hits, key=score, reverse=True)


def is_hard_specialized(hit: SearchHit, terms: Sequence[str]) -> bool:
    term_stems = {stem_token(term) for term in terms}
    haystack = f"{hit.title.lower()} {hit.path.lower()}"
    for phrase in HARD_SPECIALIZED:
        if phrase in haystack and not _mentions_specialized(phrase, term_stems):
            return True
    return False


def is_sensitive_irrelevant(hit: SearchHit, terms: Sequence[str]) -> bool:
    term_stems = {stem_token(term) for term in terms}
    haystack = f"{hit.title.lower()} {hit.path.lower()}"
    for phrase in SENSITIVE_DOCS:
        if phrase in haystack:
            words = {stem_token(word) for word in re.findall(r"[a-z]+", phrase)}
            if not (words & term_stems):
                return True
    return False


def content_match_count(hit: SearchHit, terms: Sequence[str]) -> int:
    tokens = TOKEN_RE.findall(hit.content.lower())
    return sum(
        1
        for term in terms
        if any(token_matches(token, term) for token in tokens)
    )


def usable_sentence_match_count(hit: SearchHit, terms: Sequence[str]) -> int:
    sentences = split_sentences(hit.content)[:14]
    if not sentences:
        return 0
    tokens = TOKEN_RE.findall(hit.heading.lower()) + [
        token
        for sentence in sentences
        for token in TOKEN_RE.findall(sentence.lower())
    ]
    return sum(
        1
        for term in terms
        if any(token_matches(token, term) for token in tokens)
    )


def best_snippet(hit: SearchHit, terms: Sequence[str], limit: int = 400) -> str:
    """Start the citation preview at the sentence that best matches the query."""
    sentences = split_sentences(hit.content)
    if not sentences:
        return " ".join(hit.content.split())[:limit]

    token_rows = [TOKEN_RE.findall(sentence.lower()) for sentence in sentences]
    best_index = 0
    best_score = -1
    for index, tokens in enumerate(token_rows):
        score = sum(
            1
            for term in terms
            if any(token_matches(token, term) for token in tokens)
        )
        if score > best_score:
            best_index = index
            best_score = score

    snippet = " ".join(sentences[best_index:])
    return snippet[:limit]


def needs_history(question: str, history: Sequence[Turn]) -> bool:
    if not history:
        return False
    if DEICTIC_WORDS.search(question):
        return True
    if FOLLOW_UP_PHRASES.search(question.strip()) and len(query_terms(question)) <= 3:
        return True
    return False


def build_retrieval_query(question: str, history: Sequence[Turn]) -> str:
    if not needs_history(question, history):
        return question
    previous = history[-1].question.strip()
    return f"{question} {previous}".strip()


def citation_indexes(text: str) -> list[int]:
    return sorted({int(match) for match in CITATION_RE.findall(text)})


def looks_like_refusal(text: str) -> bool:
    lowered = text.lower()
    return any(marker in lowered for marker in REFUSAL_MARKERS)


class PolicyAgent:
    """Answers policy questions strictly from the indexed github/site-policy corpus."""

    def __init__(
        self,
        settings: Settings,
        store: PolicyStore | None = None,
        answerer: Answerer | None = None,
    ):
        self.settings = settings
        self.store = store or ensure_ready(settings, log=lambda _: None)
        self.fallback: Answerer = OfflineAnswerer()
        self.init_warning: str | None = None
        self._requests = 0
        self._refusals = 0
        self._latencies_ms: deque[float] = deque(maxlen=200)

        if answerer is not None:
            self.answerer = answerer
        else:
            try:
                self.answerer = build_answerer(settings)
            except LLMError as exc:
                self.answerer = self.fallback
                self.init_warning = f"{exc} Falling back to the offline extractor."

    @property
    def provider_name(self) -> str:
        return self.answerer.name

    def _record_telemetry(self, answer: AgentAnswer) -> AgentAnswer:
        self._requests += 1
        if answer.refused:
            self._refusals += 1
        self._latencies_ms.append(answer.retrieval_ms + answer.answer_ms)
        return answer

    def telemetry_summary(self) -> dict:
        samples = sorted(self._latencies_ms)
        if not samples:
            return {"requests": self._requests, "refusals": self._refusals, "p50_ms": 0.0, "p95_ms": 0.0}
        p50_idx = min(len(samples) - 1, int(round((len(samples) - 1) * 0.50)))
        p95_idx = min(len(samples) - 1, int(round((len(samples) - 1) * 0.95)))
        return {
            "requests": self._requests,
            "refusals": self._refusals,
            "p50_ms": round(samples[p50_idx], 2),
            "p95_ms": round(samples[p95_idx], 2),
        }

    def _retrieve(self, query: str, limit: int) -> list[SearchHit]:
        terms = query_terms(query)
        if not terms:
            return []

        pool_size = max(limit * 12, 80)
        hits = self.store.search(query, pool_size, require_all=False)

        if len(terms) <= 2:
            required = len(terms)
        else:
            required = max(2, math.ceil(len(terms) / 2))

        filtered = [
            hit for hit in hits if matched_term_count(hit, terms) >= required
        ]
        folder = preferred_folder(terms)
        if folder:
            routed = [hit for hit in filtered if f"/{folder}/" in hit.path]
            if routed:
                filtered = routed

        ranked = rerank(filtered, terms)
        ranked = [
            hit
            for hit in ranked
            if not is_hard_specialized(hit, terms)
            and not is_sensitive_irrelevant(hit, terms)
        ]

        return self._best_per_path(ranked, terms)[:limit]

    @staticmethod
    def _best_per_path(hits: Sequence[SearchHit], terms: Sequence[str]) -> list[SearchHit]:
        best: dict[str, tuple[tuple[int, float], SearchHit]] = {}
        for hit in hits:
            first_chunk_bonus = 0.4 if hit.start_line <= 12 else 0.0
            key = (
                usable_sentence_match_count(hit, terms),
                hit.score + first_chunk_bonus,
            )
            current = best.get(hit.path)
            if current is None or key > current[0]:
                best[hit.path] = (key, hit)

        ordered: list[SearchHit] = []
        seen: set[str] = set()
        for hit in hits:
            if hit.path in seen:
                continue
            seen.add(hit.path)
            ordered.append(best[hit.path][1])
        return ordered

    def _finalize_answer(
        self,
        question: str,
        retrieval_query: str,
        hits: Sequence[SearchHit],
        history: Sequence[Turn],
        text: str,
        provider: str,
        warning: str | None,
        retrieval_ms: float = 0.0,
        answer_ms: float = 0.0,
    ) -> AgentAnswer:
        cited = citation_indexes(text)
        invalid = [index for index in cited if not 1 <= index <= len(hits)]
        if invalid:
            text = self._drop_invalid_citations(text, len(hits))
            cited = citation_indexes(text)
            warning = (
                (warning + " " if warning else "")
                + f"Removed out-of-range citations: {invalid}."
            )

        if provider == "anthropic" and not cited:
            offline = self.fallback.answer(question, retrieval_query, hits, history)
            if offline != REFUSAL_TEXT:
                text = offline
                cited = citation_indexes(text)
                provider = "offline-fallback"
                warning = (
                    (warning + " " if warning else "")
                    + "Claude's answer contained no citations, so an extractive "
                    "answer from the same sources was returned."
                )

        refused = looks_like_refusal(text) and not cited
        terms = query_terms(retrieval_query)
        citations = [
            Citation(
                index=index,
                title=hit.title,
                heading=hit.heading,
                path=hit.path,
                url=hit.url,
                snippet=best_snippet(hit, terms),
                cited=index in cited,
                start_line=hit.start_line,
                end_line=hit.end_line,
            )
            for index, hit in enumerate(hits, start=1)
        ]

        return self._record_telemetry(
            AgentAnswer(
                question=question,
                answer=text,
                citations=citations,
                cited_indexes=cited,
                provider=provider,
                refused=refused,
                retrieval_query=retrieval_query,
                warning=warning,
                retrieval_ms=retrieval_ms,
                answer_ms=answer_ms,
            )
        )

    def ask(
        self,
        question: str,
        history: Sequence[Turn] | None = None,
    ) -> AgentAnswer:
        question = " ".join(question.split())
        if not question:
            raise ValueError("Question must not be empty.")

        history = list(history or [])
        retrieval_query = build_retrieval_query(question, history)
        if PROMPT_INJECTION_RE.search(question):
            return self._record_telemetry(
                AgentAnswer(
                    question=question,
                    answer=REFUSAL_TEXT,
                    citations=[],
                    cited_indexes=[],
                    provider=self.answerer.name,
                    refused=True,
                    retrieval_query=retrieval_query,
                    warning=self.init_warning,
                )
            )
        t0 = time.perf_counter()
        hits = self._retrieve(retrieval_query, self.settings.top_k)
        retrieval_ms = (time.perf_counter() - t0) * 1000.0

        if not hits:
            return self._record_telemetry(
                AgentAnswer(
                    question=question,
                    answer=REFUSAL_TEXT,
                    citations=[],
                    cited_indexes=[],
                    provider=self.answerer.name,
                    refused=True,
                    retrieval_query=retrieval_query,
                    warning=self.init_warning,
                    retrieval_ms=retrieval_ms,
                    answer_ms=0.0,
                )
            )

        warning = self.init_warning
        provider = self.answerer.name
        t1 = time.perf_counter()
        try:
            text = self.answerer.answer(question, retrieval_query, hits, history)
        except LLMError as exc:
            text = self.fallback.answer(question, retrieval_query, hits, history)
            provider = "offline-fallback"
            warning = f"{exc} Answered with the offline extractor instead."
        answer_ms = (time.perf_counter() - t1) * 1000.0

        return self._finalize_answer(
            question,
            retrieval_query,
            hits,
            history,
            text,
            provider,
            warning,
            retrieval_ms=retrieval_ms,
            answer_ms=answer_ms,
        )

    def ask_stream(
        self,
        question: str,
        history: Sequence[Turn] | None = None,
    ) -> Iterator[dict]:
        question = " ".join(question.split())
        if not question:
            raise ValueError("Question must not be empty.")
        history_list = list(history or [])

        def _events() -> Iterator[dict]:
            retrieval_query = build_retrieval_query(question, history_list)
            if PROMPT_INJECTION_RE.search(question):
                refusal = self._record_telemetry(
                    AgentAnswer(
                        question=question,
                        answer=REFUSAL_TEXT,
                        citations=[],
                        cited_indexes=[],
                        provider=self.answerer.name,
                        refused=True,
                        retrieval_query=retrieval_query,
                        warning=self.init_warning,
                    )
                )
                yield {"type": "done", "result": refusal.to_dict()}
                return
            t0 = time.perf_counter()
            hits = self._retrieve(retrieval_query, self.settings.top_k)
            retrieval_ms = (time.perf_counter() - t0) * 1000.0
            if not hits:
                refusal = self._record_telemetry(
                    AgentAnswer(
                        question=question,
                        answer=REFUSAL_TEXT,
                        citations=[],
                        cited_indexes=[],
                        provider=self.answerer.name,
                        refused=True,
                        retrieval_query=retrieval_query,
                        warning=self.init_warning,
                        retrieval_ms=retrieval_ms,
                        answer_ms=0.0,
                    )
                )
                yield {"type": "done", "result": refusal.to_dict()}
                return

            terms = query_terms(retrieval_query)
            preview_sources = [
                Citation(
                    index=index,
                    title=hit.title,
                    heading=hit.heading,
                    path=hit.path,
                    url=hit.url,
                    snippet=best_snippet(hit, terms),
                    cited=False,
                    start_line=hit.start_line,
                    end_line=hit.end_line,
                ).to_dict()
                for index, hit in enumerate(hits, start=1)
            ]
            yield {
                "type": "sources",
                "retrieval_query": retrieval_query,
                "sources": preview_sources,
            }

            warning = self.init_warning
            provider = self.answerer.name
            chunks: list[str] = []
            t1 = time.perf_counter()
            try:
                stream_fn = getattr(self.answerer, "stream_answer", None)
                if callable(stream_fn):
                    for delta in stream_fn(
                        question, retrieval_query, hits, history_list
                    ):
                        chunks.append(delta)
                        yield {"type": "delta", "text": delta}
                    text = "".join(chunks).strip()
                else:
                    text = self.answerer.answer(
                        question, retrieval_query, hits, history_list
                    )
                    yield {"type": "delta", "text": text}
            except LLMError as exc:
                text = self.fallback.answer(
                    question, retrieval_query, hits, history_list
                )
                provider = "offline-fallback"
                warning = f"{exc} Answered with the offline extractor instead."
            answer_ms = (time.perf_counter() - t1) * 1000.0

            final = self._finalize_answer(
                question,
                retrieval_query,
                hits,
                history_list,
                text,
                provider,
                warning,
                retrieval_ms=retrieval_ms,
                answer_ms=answer_ms,
            )
            yield {"type": "done", "result": final.to_dict()}

        return _events()

    @staticmethod
    def _drop_invalid_citations(text: str, count: int) -> str:
        def replace(match: re.Match) -> str:
            value = int(match.group(1))
            return match.group(0) if 1 <= value <= count else ""

        return CITATION_RE.sub(replace, text)


class Conversation:
    """Keeps a bounded turn history so follow-up questions resolve correctly."""

    def __init__(self, agent: PolicyAgent, max_turns: int = 8):
        self.agent = agent
        self.max_turns = max_turns
        self._turns: list[Turn] = []

    @property
    def history(self) -> list[Turn]:
        return list(self._turns)

    def ask(self, question: str) -> AgentAnswer:
        answer = self.agent.ask(question, self._turns)
        self._turns.append(Turn(question=question, answer=answer.answer))
        if len(self._turns) > self.max_turns:
            self._turns.pop(0)
        return answer

    def reset(self) -> None:
        self._turns.clear()
