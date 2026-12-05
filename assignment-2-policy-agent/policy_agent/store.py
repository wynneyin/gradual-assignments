"""SQLite FTS5 index and retrieval for GitHub policy chunks."""

from __future__ import annotations

import json
import re
import sqlite3
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterable

from .config import Settings
from .corpus import Chunk, corpus_version, ensure_corpus, load_chunks

TOKEN_RE = re.compile(r"[A-Za-z][A-Za-z0-9]+")

STOPWORDS = {
    "a",
    "about",
    "according",
    "after",
    "all",
    "also",
    "am",
    "an",
    "and",
    "any",
    "are",
    "as",
    "at",
    "be",
    "because",
    "been",
    "before",
    "being",
    "between",
    "both",
    "but",
    "by",
    "can",
    # Policy pages often phrase rules around "transfer/rename/delete" rather
    # than the user's verb "change" (e.g. "Can I change my username?").
    "change",
    "changes",
    "changing",
    "could",
    "did",
    "do",
    "does",
    "doing",
    "done",
    "each",
    "example",
    "examples",
    "explain",
    "for",
    "from",
    "get",
    "github",
    "had",
    "happen",
    "happened",
    "happening",
    "happens",
    "has",
    "have",
    "having",
    "he",
    "her",
    "here",
    "hers",
    "him",
    "his",
    "how",
    "i",
    "if",
    "in",
    "include",
    "includes",
    "including",
    "into",
    "is",
    "it",
    "its",
    "just",
    "like",
    "many",
    "mean",
    "means",
    "me",
    "more",
    "most",
    "much",
    "my",
    "need",
    "needs",
    "no",
    "not",
    "of",
    "on",
    "or",
    "our",
    "out",
    "over",
    "own",
    "please",
    "say",
    "says",
    "she",
    "should",
    "so",
    "some",
    "somebody",
    "someone",
    "such",
    "tell",
    "than",
    "that",
    "the",
    "their",
    "them",
    "then",
    "there",
    "these",
    "they",
    "this",
    "those",
    "to",
    "too",
    "under",
    "up",
    "us",
    "use",
    "used",
    "uses",
    "using",
    "very",
    "want",
    "wants",
    "was",
    "we",
    "were",
    "what",
    "when",
    "where",
    "which",
    "while",
    "who",
    "why",
    "will",
    "with",
    "work",
    "works",
    "would",
    "you",
    "your",
    "policies",
    "policy",
}


@dataclass(frozen=True)
class SearchHit:
    chunk_id: int
    title: str
    heading: str
    content: str
    path: str
    url: str
    score: float
    start_line: int
    end_line: int

    def to_dict(self) -> dict:
        return {
            "chunk_id": self.chunk_id,
            "title": self.title,
            "heading": self.heading,
            "snippet": " ".join(self.content.split())[:240],
            "path": self.path,
            "url": self.url,
            "start_line": self.start_line,
            "end_line": self.end_line,
            "score": round(self.score, 4),
        }


def query_terms(text: str) -> list[str]:
    terms: list[str] = []
    seen: set[str] = set()
    for match in TOKEN_RE.findall(text.lower()):
        if len(match) < 2 or match in STOPWORDS or match in seen:
            continue
        seen.add(match)
        terms.append(match)
        if len(terms) >= 12:
            break
    return terms


STEM_SUFFIXES = (
    "ational",
    "ations",
    "ation",
    "ments",
    "ment",
    "ings",
    "ing",
    "ies",
    "ied",
    "ers",
    "er",
    "ed",
    "es",
    "s",
)


def stem_token(token: str) -> str:
    """Small stemmer used only for lexical coverage, not for FTS queries."""
    for suffix in STEM_SUFFIXES:
        if len(token) >= len(suffix) + 4 and token.endswith(suffix):
            return token[: -len(suffix)]
    return token


def token_matches(token: str, term: str) -> bool:
    """Checks whether an indexed token covers a query term (with light stemming)."""
    if {token, term} & {"office"} and ({token, term} & {"officer", "officers"}):
        return False
    token_stem = stem_token(token)
    term_stem = stem_token(term)
    if token_stem == term_stem:
        return True
    shortest = min(len(token_stem), len(term_stem))
    if shortest >= 4 and (
        token_stem.startswith(term_stem) or term_stem.startswith(token_stem)
    ):
        return True
    return False


class PolicyStore:
    """Read/write access to the FTS5 policy index."""

    def __init__(self, index_path: Path):
        self.index_path = Path(index_path)

    def exists(self) -> bool:
        return self.index_path.exists()

    def connect(self) -> sqlite3.Connection:
        connection = sqlite3.connect(self.index_path)
        connection.row_factory = sqlite3.Row
        return connection

    def build(self, chunks: Iterable[Chunk], source_meta: dict | None = None) -> dict:
        self.index_path.parent.mkdir(parents=True, exist_ok=True)
        if self.index_path.exists():
            self.index_path.unlink()

        chunk_list = list(chunks)
        connection = self.connect()
        try:
            connection.executescript(
                """
                PRAGMA journal_mode = WAL;
                CREATE TABLE documents (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    path TEXT UNIQUE NOT NULL,
                    title TEXT NOT NULL
                );
                CREATE TABLE chunks (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    document_id INTEGER NOT NULL REFERENCES documents(id),
                    title TEXT NOT NULL,
                    heading TEXT NOT NULL,
                    content TEXT NOT NULL,
                    start_line INTEGER NOT NULL,
                    end_line INTEGER NOT NULL,
                    url TEXT NOT NULL
                );
                CREATE VIRTUAL TABLE chunks_fts USING fts5(
                    content, heading, title,
                    content='chunks',
                    content_rowid='id',
                    tokenize='porter'
                );
                CREATE TABLE meta (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL
                );
                """
            )

            document_ids: dict[str, int] = {}
            for chunk in chunk_list:
                if chunk.path not in document_ids:
                    cursor = connection.execute(
                        "INSERT INTO documents (path, title) VALUES (?, ?)",
                        (chunk.path, chunk.title),
                    )
                    document_ids[chunk.path] = int(cursor.lastrowid)

            connection.executemany(
                """
                INSERT INTO chunks
                    (document_id, title, heading, content, start_line, end_line, url)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                [
                    (
                        document_ids[chunk.path],
                        chunk.title,
                        chunk.heading,
                        chunk.content,
                        chunk.start_line,
                        chunk.end_line,
                        chunk.url,
                    )
                    for chunk in chunk_list
                ],
            )
            connection.execute("INSERT INTO chunks_fts(chunks_fts) VALUES ('rebuild')")

            meta = {
                "built_at": datetime.now(timezone.utc).isoformat(),
                "documents": str(len(document_ids)),
                "chunks": str(len(chunk_list)),
            }
            if source_meta:
                meta.update(
                    {
                        "source_repo": str(source_meta.get("repo", "")),
                        "source_branch": str(source_meta.get("branch", "")),
                        "source_sha256": str(source_meta.get("tarball_sha256", "")),
                        "source_downloaded_at": str(
                            source_meta.get("downloaded_at", "")
                        ),
                    }
                )
            connection.executemany(
                "INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)",
                list(meta.items()),
            )
            connection.commit()
        finally:
            connection.close()

        return self.stats()

    def stats(self) -> dict:
        if not self.index_path.exists():
            return {"documents": 0, "chunks": 0, "built_at": None}
        connection = self.connect()
        try:
            meta = {
                row["key"]: row["value"]
                for row in connection.execute("SELECT key, value FROM meta")
            }
            return {
                "documents": int(meta.get("documents", 0)),
                "chunks": int(meta.get("chunks", 0)),
                "built_at": meta.get("built_at"),
                "source_repo": meta.get("source_repo"),
                "source_branch": meta.get("source_branch"),
                "source_sha256": meta.get("source_sha256"),
                "source_downloaded_at": meta.get("source_downloaded_at"),
            }
        finally:
            connection.close()

    def search(
        self,
        query: str,
        limit: int = 6,
        require_all: bool = False,
    ) -> list[SearchHit]:
        if not self.index_path.exists():
            return []
        terms = query_terms(query)
        if not terms:
            return []

        operator = " AND " if require_all else " OR "
        match_expression = operator.join(terms)
        connection = self.connect()
        try:
            rows = connection.execute(
                """
                SELECT
                    c.id AS chunk_id,
                    c.title AS title,
                    c.heading AS heading,
                    c.content AS content,
                    c.url AS url,
                    c.start_line AS start_line,
                    c.end_line AS end_line,
                    d.path AS path,
                    bm25(chunks_fts, 1.0, 3.0, 4.0) AS rank
                FROM chunks_fts
                JOIN chunks c ON c.id = chunks_fts.rowid
                JOIN documents d ON d.id = c.document_id
                WHERE chunks_fts MATCH ?
                ORDER BY rank
                LIMIT ?
                """,
                (match_expression, max(1, limit)),
            ).fetchall()
        except sqlite3.OperationalError:
            return []
        finally:
            connection.close()

        return [
            SearchHit(
                chunk_id=int(row["chunk_id"]),
                title=str(row["title"]),
                heading=str(row["heading"]),
                content=str(row["content"]),
                path=str(row["path"]),
                url=str(row["url"]),
                score=-float(row["rank"]),
                start_line=int(row["start_line"]),
                end_line=int(row["end_line"]),
            )
            for row in rows
        ]

    def document_paths(self) -> set[str]:
        if not self.index_path.exists():
            return set()
        connection = self.connect()
        try:
            return {
                str(row["path"])
                for row in connection.execute("SELECT path FROM documents")
            }
        finally:
            connection.close()

    def meta(self) -> dict:
        if not self.index_path.exists():
            return {}
        connection = self.connect()
        try:
            return {
                row["key"]: row["value"]
                for row in connection.execute("SELECT key, value FROM meta")
            }
        finally:
            connection.close()


def ensure_ready(
    settings: Settings,
    force: bool = False,
    log=print,
) -> PolicyStore:
    """Ensures corpus + index exist and are in sync, building when needed."""
    corpus_dir = ensure_corpus(settings, force=force, log=log)
    store = PolicyStore(settings.index_path)
    version = corpus_version(corpus_dir)
    source_sha = str(version.get("tarball_sha256", ""))

    rebuild = force or not store.exists()
    if not rebuild:
        meta = store.meta()
        if source_sha and meta.get("source_sha256") not in {None, "", source_sha}:
            rebuild = True

    if rebuild:
        log("Indexing github/site-policy with SQLite FTS5…")
        chunks = load_chunks(corpus_dir)
        stats = store.build(chunks, source_meta=version)
        log(
            f"Indexed {stats['chunks']} chunks from {stats['documents']} policy files."
        )
    return store
