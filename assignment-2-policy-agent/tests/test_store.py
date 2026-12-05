from __future__ import annotations

from pathlib import Path

from policy_agent.config import Settings
from policy_agent.corpus import iter_corpus_chunks
from policy_agent.store import PolicyStore, query_terms, stem_token, token_matches


def test_stats_and_meta(store: PolicyStore) -> None:
    stats = store.stats()

    assert stats["documents"] == 4
    assert stats["chunks"] > 0
    assert stats["source_repo"] == "github/site-policy"
    assert stats["source_branch"] == "main"
    assert stats["source_sha256"] == "deadbeef"


def test_query_terms_drops_stopwords_and_duplicates() -> None:
    assert query_terms("How do I delete my personal data?") == [
        "delete",
        "personal",
        "data",
    ]
    assert query_terms("Does that include cookies?") == ["cookies"]
    assert query_terms("What does that include for tracking?") == ["tracking"]
    assert query_terms("data data DATA") == ["data"]
    assert query_terms("the and of") == []


def test_query_terms_caps_length() -> None:
    words = " ".join(f"term{index}" for index in range(30))
    assert len(query_terms(words)) == 12


def test_search_returns_best_matching_document(store: PolicyStore) -> None:
    hits = store.search("delete personal data", limit=5)

    assert hits
    assert hits[0].path.endswith("sample-privacy.md")
    assert "delete your personal data" in hits[0].content.lower()
    assert hits[0].score > 0


def test_search_handles_stemming(store: PolicyStore) -> None:
    hits = store.search("reporting vulnerabilities", limit=5)

    assert hits
    assert any(hit.path.endswith("sample-security.md") for hit in hits)


def test_search_empty_or_stopword_query_returns_nothing(store: PolicyStore) -> None:
    assert store.search("") == []
    assert store.search("the and of") == []


def test_search_require_all_intersects_terms(store: PolicyStore) -> None:
    loose = store.search("delete cookies", limit=10, require_all=False)
    strict = store.search("delete cookies", limit=10, require_all=True)

    assert loose
    assert strict == []


def test_document_paths_lists_every_indexed_file(store: PolicyStore) -> None:
    assert store.document_paths() == {
        "Policies/acceptable-use-policies/sample-use.md",
        "Policies/privacy-policies/sample-cookies.md",
        "Policies/privacy-policies/sample-privacy.md",
        "Policies/security-policies/sample-security.md",
    }


def test_build_replaces_previous_index(
    settings: Settings, corpus_dir: Path
) -> None:
    store = PolicyStore(settings.index_path)
    chunks = list(iter_corpus_chunks(corpus_dir))
    store.build(chunks[:1], source_meta={"repo": "github/site-policy"})
    first = store.stats()
    store.build(chunks, source_meta={"repo": "github/site-policy"})
    second = store.stats()

    assert first["documents"] == 1
    assert second["documents"] == 4
    assert second["chunks"] > first["chunks"]


def test_stem_and_token_matching() -> None:
    assert stem_token("submissions") == "submission"
    assert stem_token("cookies") == "cook"
    assert token_matches("cookies", "cookie")
    assert token_matches("vulnerability", "vulnerabilities")
    assert not token_matches("officers", "office")
    assert not token_matches("spam", "security")
