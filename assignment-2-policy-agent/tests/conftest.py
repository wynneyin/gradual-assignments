from __future__ import annotations

from pathlib import Path

import pytest

from policy_agent.config import Settings
from policy_agent.corpus import iter_corpus_chunks
from policy_agent.llm import OfflineAnswerer
from policy_agent.store import PolicyStore

PRIVACY_DOC = """---
title: Sample Privacy Statement
description: How the sample service handles personal data.
---

# Sample Privacy Statement

## Deleting your data

You can delete your personal data from your account settings at any time.
We retain some records where the law requires us to keep them for longer.
"""

COOKIES_DOC = """---
title: Sample Cookies Policy
---

# Sample Cookies Policy

## Cookies we use

We use cookies to keep you signed in, and some cookies support personal data preferences.
You can control cookies through your browser settings.
"""

ACCEPTABLE_USE_DOC = """---
title: Sample Acceptable Use Policies
---

# Sample Acceptable Use Policies

## Spam and automation

You may not use automation to post promotional links or spam other users.
Sending bulk unsolicited messages is not allowed on the platform.

## Security testing

Do not attempt to exploit vulnerabilities in other users' repositories.
"""

SECURITY_DOC = """# Coordinated Disclosure

## Reporting vulnerabilities

Report a security vulnerability privately through the bug bounty program.
Do not open a public issue for an undisclosed vulnerability.
"""


@pytest.fixture()
def corpus_dir(tmp_path: Path) -> Path:
    root = tmp_path / "site-policy"
    policy_dir = root / "Policies"

    privacy = policy_dir / "privacy-policies" / "sample-privacy.md"
    cookies = policy_dir / "privacy-policies" / "sample-cookies.md"
    acceptable = policy_dir / "acceptable-use-policies" / "sample-use.md"
    security = policy_dir / "security-policies" / "sample-security.md"
    for path in (privacy, cookies, acceptable, security):
        path.parent.mkdir(parents=True, exist_ok=True)
    privacy.write_text(PRIVACY_DOC, encoding="utf-8")
    cookies.write_text(COOKIES_DOC, encoding="utf-8")
    acceptable.write_text(ACCEPTABLE_USE_DOC, encoding="utf-8")
    security.write_text(SECURITY_DOC, encoding="utf-8")
    return root


@pytest.fixture()
def settings(tmp_path: Path) -> Settings:
    data_dir = tmp_path / "data"
    return Settings(
        data_dir=data_dir,
        corpus_dir=data_dir / "site-policy",
        index_path=data_dir / "index" / "policies.sqlite3",
        provider="offline",
        model="test-model",
        top_k=4,
    )


@pytest.fixture()
def store(settings: Settings, corpus_dir: Path) -> PolicyStore:
    index = PolicyStore(settings.index_path)
    index.build(
        iter_corpus_chunks(corpus_dir),
        source_meta={
            "repo": "github/site-policy",
            "branch": "main",
            "tarball_sha256": "deadbeef",
            "downloaded_at": "2026-01-01T00:00:00+00:00",
        },
    )
    return index


@pytest.fixture()
def answerer() -> OfflineAnswerer:
    return OfflineAnswerer()


@pytest.fixture()
def agent(settings: Settings, store: PolicyStore, answerer: OfflineAnswerer):
    from policy_agent.agent import PolicyAgent

    return PolicyAgent(settings, store=store, answerer=answerer)
