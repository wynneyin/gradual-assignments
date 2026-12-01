"""Configuration for the github/site-policy support agent."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

PACKAGE_DIR = Path(__file__).resolve().parent
PROJECT_DIR = PACKAGE_DIR.parent

SOURCE_REPO = "github/site-policy"
SOURCE_BRANCH = "main"
SOURCE_TARBALL_URL = (
    f"https://codeload.github.com/{SOURCE_REPO}/tar.gz/refs/heads/{SOURCE_BRANCH}"
)
SOURCE_BLOB_BASE = f"https://github.com/{SOURCE_REPO}/blob/{SOURCE_BRANCH}/"
DEFAULT_MODEL = "claude-opus-5-5"


@dataclass(frozen=True)
class Settings:
    data_dir: Path
    corpus_dir: Path
    index_path: Path
    provider: str = "auto"
    model: str = DEFAULT_MODEL
    top_k: int = 6

    @classmethod
    def from_env(cls) -> "Settings":
        load_dotenv(PROJECT_DIR / ".env")
        data_dir = Path(
            os.getenv("POLICY_AGENT_DATA_DIR") or PROJECT_DIR / "data"
        ).expanduser()
        data_dir = data_dir.resolve()
        provider = os.getenv("POLICY_AGENT_PROVIDER", "auto").strip().lower()
        if provider not in {"auto", "anthropic", "offline"}:
            provider = "auto"
        try:
            top_k = max(1, min(12, int(os.getenv("POLICY_AGENT_TOP_K", "6"))))
        except ValueError:
            top_k = 6
        return cls(
            data_dir=data_dir,
            corpus_dir=data_dir / "site-policy",
            index_path=data_dir / "index" / "policies.sqlite3",
            provider=provider,
            model=os.getenv("POLICY_AGENT_MODEL", DEFAULT_MODEL),
            top_k=top_k,
        )

    @property
    def effective_provider(self) -> str:
        if self.provider == "auto":
            return "anthropic" if os.getenv("ANTHROPIC_API_KEY") else "offline"
        return self.provider
