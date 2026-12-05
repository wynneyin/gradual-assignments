from __future__ import annotations

import io
import tarfile
from pathlib import Path

import pytest

from policy_agent.corpus import (
    _safe_extract,
    clean_markdown,
    iter_corpus_chunks,
    parse_markdown,
    slugify_heading,
    split_content,
    split_front_matter,
)
from policy_agent.text import split_sentences

from .conftest import ACCEPTABLE_USE_DOC


def test_split_front_matter_returns_metadata_and_body() -> None:
    metadata, body = split_front_matter(ACCEPTABLE_USE_DOC)

    assert metadata["title"] == "Sample Acceptable Use Policies"
    assert "description" not in metadata
    assert body.startswith("\n# Sample Acceptable Use Policies")
    assert "---" not in body.splitlines()[0]


def test_split_front_matter_without_block() -> None:
    metadata, body = split_front_matter("# Title\n\nBody")

    assert metadata == {}
    assert body == "# Title\n\nBody"


def test_parse_markdown_builds_heading_scoped_chunks() -> None:
    chunks = parse_markdown(ACCEPTABLE_USE_DOC, "Policies/sample-use.md")

    headings = [chunk.heading for chunk in chunks]
    assert "Sample Acceptable Use Policies > Spam and automation" in headings
    assert "Sample Acceptable Use Policies > Security testing" in headings
    assert all(chunk.title == "Sample Acceptable Use Policies" for chunk in chunks)

    spam = next(chunk for chunk in chunks if "Spam" in chunk.heading)
    assert "use automation to post promotional links" in spam.content
    assert spam.path == "Policies/sample-use.md"
    assert spam.url.endswith("Policies/sample-use.md#spam-and-automation")


def test_parse_markdown_line_numbers_include_front_matter() -> None:
    text = "---\ntitle: Example\n---\n\n# Example\n\n## Section\n\nThis sentence is long enough to become a chunk.\n"
    chunks = parse_markdown(text, "Policies/example.md")

    assert len(chunks) == 1
    chunk = chunks[0]
    assert chunk.start_line == 8
    assert chunk.end_line == 9
    assert chunk.content.startswith("This sentence")


def test_parse_markdown_uses_h1_when_front_matter_has_no_title() -> None:
    text = "# My Policy Title\n\nA body sentence that is long enough to index.\n"
    chunks = parse_markdown(text, "Policies/my-policy.md")

    assert chunks[0].title == "My Policy Title"


def test_parse_markdown_skips_short_blocks() -> None:
    text = "# Title\n\n## Empty\n\nTiny.\n"
    assert parse_markdown(text, "Policies/short.md") == []


def test_clean_markdown_strips_links_and_emphasis() -> None:
    cleaned = clean_markdown(
        "**Bold** and _italic_ with [a link](https://example.com) and `code`."
    )

    assert cleaned == "Bold and italic with a link and code."


def test_clean_markdown_resolves_autotitle_and_liquid_variables() -> None:
    raw = (
        "See our [AUTOTITLE](/site-policy/content-removal-policies/github-trademark-policy#scope) page "
        "or submit via {% data variables.contact.contact_dmca %} on {% data variables.product.prodname_dotcom %}."
    )
    cleaned = clean_markdown(raw)

    assert "AUTOTITLE" not in cleaned
    assert "{%" not in cleaned
    assert "GitHub Trademark Policy" in cleaned
    assert "DMCA Takedown Notice form" in cleaned
    assert "GitHub.com" in cleaned


def test_clean_markdown_separates_unpunctuated_bullet_items() -> None:
    raw = (
        "Prohibited conduct:\n"
        "- Automated bulk activity, such as\n"
        "- Personal email addresses\n"
        "- Phone numbers\n"
        "- Physical addresses."
    )
    cleaned = clean_markdown(raw)
    sentences = split_sentences(cleaned)

    assert len(sentences) == 1
    assert "Automated bulk activity, such as: Personal email addresses; Phone numbers; Physical addresses." in sentences[0]


def test_split_sentences_preserves_common_abbreviations() -> None:
    text = (
        "Uploads to GitHub may be subject to trade control regulations, including under "
        "the U.S. Export Administration Regulations and section G. Submitting Notices. "
        "Users must comply with applicable export laws at all times."
    )
    sentences = split_sentences(text)

    assert len(sentences) == 2
    assert "U.S. Export Administration Regulations" in sentences[0]
    assert "section G. Submitting Notices." in sentences[0]


def test_slugify_heading() -> None:
    assert slugify_heading("What About Forks? (or What's a Fork?)") == (
        "what-about-forks-or-whats-a-fork"
    )


def test_split_content_keeps_pieces_within_limit() -> None:
    paragraphs = ["word " * 120 for _ in range(6)]
    pieces = split_content("\n\n".join(paragraphs), max_chars=500)

    assert len(pieces) > 1
    assert all(len(piece) <= 500 for piece in pieces)
    assert all(piece.strip() for piece in pieces)


def test_split_content_returns_empty_for_blank_input() -> None:
    assert split_content("   \n\n  ") == []


def test_iter_corpus_chunks_reads_policies_directory(corpus_dir: Path) -> None:
    chunks = list(iter_corpus_chunks(corpus_dir))

    assert chunks
    paths = [chunk.path for chunk in chunks]
    assert paths == sorted(paths)
    assert set(paths) == {
        "Policies/acceptable-use-policies/sample-use.md",
        "Policies/privacy-policies/sample-cookies.md",
        "Policies/privacy-policies/sample-privacy.md",
        "Policies/security-policies/sample-security.md",
    }


def test_safe_extract_rejects_path_traversal(tmp_path: Path) -> None:
    tarball = tmp_path / "evil.tar.gz"
    with tarfile.open(tarball, "w:gz") as archive:
        payload = b"escaped"
        info = tarfile.TarInfo("../escape.txt")
        info.size = len(payload)
        archive.addfile(info, io.BytesIO(payload))

    with pytest.raises(RuntimeError, match="Unsafe path"):
        _safe_extract(tarball, tmp_path / "destination")


def test_safe_extract_rejects_links(tmp_path: Path) -> None:
    tarball = tmp_path / "link.tar.gz"
    with tarfile.open(tarball, "w:gz") as archive:
        info = tarfile.TarInfo("link")
        info.type = tarfile.SYMTYPE
        info.linkname = "/etc/passwd"
        archive.addfile(info)

    with pytest.raises(RuntimeError, match="Links are not allowed"):
        _safe_extract(tarball, tmp_path / "destination")
