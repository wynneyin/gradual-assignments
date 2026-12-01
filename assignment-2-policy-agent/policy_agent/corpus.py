"""Download and parse github/site-policy into citable chunks."""

from __future__ import annotations

import hashlib
import json
import re
import shutil
import tarfile
import tempfile
import urllib.request
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterable
from urllib.parse import quote

from .config import (
    SOURCE_BLOB_BASE,
    SOURCE_BRANCH,
    SOURCE_REPO,
    SOURCE_TARBALL_URL,
    Settings,
)

FRONT_MATTER_RE = re.compile(r"\A---\r?\n(.*?)\r?\n---\r?\n", re.DOTALL)
HEADING_RE = re.compile(r"^(#{1,6})\s+(.+?)\s*#*\s*$")
LINK_RE = re.compile(r"\[([^\]]+)\]\([^)]+\)")
IMAGE_RE = re.compile(r"!\[([^\]]*)\]\([^)]+\)")
HTML_COMMENT_RE = re.compile(r"<!--.*?-->", re.DOTALL)

MAX_CHUNK_CHARS = 1500
CHUNK_OVERLAP = 120
MIN_CHUNK_CHARS = 40


@dataclass(frozen=True)
class Chunk:
    path: str
    title: str
    heading: str
    content: str
    start_line: int
    end_line: int
    url: str

    def to_dict(self) -> dict:
        return asdict(self)


def split_front_matter(text: str) -> tuple[dict[str, str], str]:
    """Returns (metadata, body). Only flat key/value front matter is read."""
    match = FRONT_MATTER_RE.match(text)
    if not match:
        return {}, text

    metadata: dict[str, str] = {}
    for line in match.group(1).splitlines():
        if not line or line.startswith((" ", "\t", "-")):
            continue
        if ":" not in line:
            continue
        key, value = line.split(":", 1)
        value = value.strip()
        if value[:1] in {"'", '"'} and value[-1:] == value[:1]:
            value = value[1:-1]
        metadata[key.strip()] = value
    return metadata, text[match.end() :]


def slugify_heading(heading: str) -> str:
    slug = heading.strip().lower()
    slug = re.sub(r"[^\w\s-]", "", slug)
    slug = re.sub(r"[\s_]+", "-", slug)
    return slug.strip("-")


def clean_markdown(text: str) -> str:
    text = HTML_COMMENT_RE.sub(" ", text)
    text = IMAGE_RE.sub(r"\1", text)
    text = LINK_RE.sub(r"\1", text)
    text = re.sub(r"\*\*|__", "", text)
    text = re.sub(r"(?<!\w)[*_]|[*_](?!\w)", "", text)
    text = text.replace("`", "")
    text = re.sub(r"^\s{0,3}#{1,6}\s*", "", text, flags=re.MULTILINE)
    text = re.sub(r"^\s*[-*+]\s+", "", text, flags=re.MULTILINE)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def split_content(content: str, max_chars: int = MAX_CHUNK_CHARS) -> list[str]:
    if len(content) <= max_chars:
        return [content] if content.strip() else []

    paragraphs = re.split(r"\n\s*\n", content)
    pieces: list[str] = []
    current = ""

    for paragraph in paragraphs:
        paragraph = paragraph.strip()
        if not paragraph:
            continue
        if not current:
            current = paragraph
        elif len(current) + 2 + len(paragraph) <= max_chars:
            current = f"{current}\n\n{paragraph}"
        else:
            pieces.append(current)
            overlap = current[-CHUNK_OVERLAP:] if CHUNK_OVERLAP else ""
            current = f"{overlap}\n\n{paragraph}".strip() if overlap else paragraph

    if current:
        pieces.append(current)

    # Hard-split pathological paragraphs that are still too long.
    result: list[str] = []
    for piece in pieces:
        while len(piece) > max_chars:
            cut = piece.rfind(" ", 0, max_chars)
            cut = cut if cut > max_chars // 2 else max_chars
            result.append(piece[:cut].strip())
            piece = piece[cut:].strip()
        if piece:
            result.append(piece)
    return result


def parse_markdown(
    text: str,
    rel_path: str,
    blob_base: str = SOURCE_BLOB_BASE,
) -> list[Chunk]:
    """Splits a policy markdown file into heading-scoped chunks."""
    metadata, body = split_front_matter(text)
    body_lines = body.splitlines()
    front_matter_lines = text[: len(text) - len(body)].count("\n")

    title = metadata.get("title", "").strip()
    if not title:
        for line in body_lines:
            match = HEADING_RE.match(line)
            if match and len(match.group(1)) == 1:
                title = match.group(2).strip()
                break
    if not title:
        title = Path(rel_path).stem.replace("-", " ").replace("_", " ").title()

    file_url = blob_base + quote(rel_path, safe="/")
    chunks: list[Chunk] = []
    heading_stack: list[tuple[int, str]] = []
    block_lines: list[str] = []
    block_start = 1

    def flush(end_line: int) -> None:
        nonlocal block_lines
        raw = "\n".join(block_lines).strip()
        if not raw:
            block_lines = []
            return

        heading = " > ".join(part for _, part in heading_stack) or title
        cleaned = clean_markdown(raw)
        if len(cleaned) >= MIN_CHUNK_CHARS:
            anchor = slugify_heading(heading.split(" > ")[-1]) if heading != title else ""
            url = f"{file_url}#{anchor}" if anchor else file_url
            for piece in split_content(cleaned):
                chunks.append(
                    Chunk(
                        path=rel_path,
                        title=title,
                        heading=heading,
                        content=piece,
                        start_line=block_start + front_matter_lines,
                        end_line=end_line + front_matter_lines,
                        url=url,
                    )
                )
        block_lines = []

    line_number = 0
    for line_number, line in enumerate(body_lines, start=1):
        heading_match = HEADING_RE.match(line)
        if heading_match:
            flush(line_number - 1)
            level = len(heading_match.group(1))
            while heading_stack and heading_stack[-1][0] >= level:
                heading_stack.pop()
            heading_stack.append((level, heading_match.group(2).strip()))
            block_start = line_number + 1
        else:
            block_lines.append(line)

    flush(line_number)
    return chunks


def iter_corpus_chunks(corpus_dir: Path) -> Iterable[Chunk]:
    policy_dir = corpus_dir / "Policies"
    if not policy_dir.exists():
        policy_dir = corpus_dir / "policies"

    for path in sorted(policy_dir.rglob("*.md")):
        rel_path = path.relative_to(corpus_dir).as_posix()
        text = path.read_text(encoding="utf-8", errors="replace")
        yield from parse_markdown(text, rel_path)


def load_chunks(corpus_dir: Path) -> list[Chunk]:
    return list(iter_corpus_chunks(corpus_dir))


def corpus_version(corpus_dir: Path) -> dict:
    version_file = corpus_dir / "INGEST_SOURCE.json"
    if version_file.exists():
        try:
            return json.loads(version_file.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError):
            return {}
    return {}


def _safe_extract(tarball: Path, destination: Path) -> None:
    with tarfile.open(tarball, "r:gz") as archive:
        for member in archive.getmembers():
            member_path = (destination / member.name).resolve()
            if not member_path.is_relative_to(destination.resolve()):
                raise RuntimeError(f"Unsafe path in archive: {member.name}")
            if member.issym() or member.islnk():
                raise RuntimeError(f"Links are not allowed in the archive: {member.name}")
        archive.extractall(destination)


def ensure_corpus(
    settings: Settings,
    force: bool = False,
    log=print,
) -> Path:
    """Downloads a fresh github/site-policy snapshot when it is missing."""
    corpus_dir = settings.corpus_dir
    version_file = corpus_dir / "INGEST_SOURCE.json"
    if version_file.exists() and not force:
        return corpus_dir

    settings.data_dir.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=settings.data_dir) as temp_name:
        temp_dir = Path(temp_name)
        tarball = temp_dir / "site-policy.tar.gz"
        log(f"Downloading {SOURCE_REPO} ({SOURCE_BRANCH})…")
        request = urllib.request.Request(
            SOURCE_TARBALL_URL,
            headers={"User-Agent": "gradual-policy-agent/1.0"},
        )
        with urllib.request.urlopen(request, timeout=120) as response:
            data = response.read()
        tarball.write_bytes(data)
        digest = hashlib.sha256(data).hexdigest()

        extracted = temp_dir / "extracted"
        extracted.mkdir()
        _safe_extract(tarball, extracted)
        roots = [path for path in extracted.iterdir() if path.is_dir()]
        if len(roots) != 1:
            raise RuntimeError("Unexpected archive layout from github/site-policy.")
        source_root = roots[0]

        corpus_dir.parent.mkdir(parents=True, exist_ok=True)
        if corpus_dir.exists():
            shutil.rmtree(corpus_dir)
        shutil.move(str(source_root), str(corpus_dir))

        file_count = sum(1 for _ in (corpus_dir / "Policies").rglob("*.md"))
        version = {
            "repo": SOURCE_REPO,
            "branch": SOURCE_BRANCH,
            "downloaded_at": datetime.now(timezone.utc).isoformat(),
            "tarball_sha256": digest,
            "policy_files": file_count,
        }
        version_file.write_text(json.dumps(version, indent=2), encoding="utf-8")

    return corpus_dir
