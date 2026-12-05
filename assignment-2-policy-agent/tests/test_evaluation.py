from __future__ import annotations

import json
from pathlib import Path
from types import SimpleNamespace

import pytest

from policy_agent.agent import AgentAnswer, Citation
from policy_agent.evaluation import (
    evaluate_item,
    load_dataset,
    run_evaluation,
    write_markdown,
)
from policy_agent.llm import REFUSAL_TEXT


class FakeStore:
    def stats(self) -> dict:
        return {
            "documents": 4,
            "chunks": 12,
            "source_repo": "github/site-policy",
            "source_sha256": "deadbeef",
            "built_at": "2026-01-01T00:00:00+00:00",
        }


class ScriptedAgent:
    provider_name = "offline"
    settings = SimpleNamespace(model="test-model")
    store = FakeStore()

    def __init__(self, responder):
        self.responder = responder
        self.calls: list[tuple[str, list]] = []

    def ask(self, question: str, history=None) -> AgentAnswer:
        history = list(history or [])
        self.calls.append((question, history))
        return self.responder(question, history)


def make_citation(path: str = "github-acceptable-use-policies.md", index: int = 1) -> Citation:
    return Citation(
        index=index,
        title="GitHub Acceptable Use Policies",
        heading="Spam and Inauthentic Activity",
        path=f"Policies/acceptable-use-policies/{path}",
        url=f"https://github.com/github/site-policy/blob/main/Policies/acceptable-use-policies/{path}",
        snippet="You may not use automated tools to post promotional links.",
        cited=True,
        start_line=10,
        end_line=12,
    )


def make_answer(question: str, refused: bool = False) -> AgentAnswer:
    if refused:
        return AgentAnswer(
            question=question,
            answer=REFUSAL_TEXT,
            citations=[],
            cited_indexes=[],
            provider="offline",
            refused=True,
            retrieval_query=question,
        )
    citation = make_citation()
    return AgentAnswer(
        question=question,
        answer="You may not use automated tools to post promotional links [1].",
        citations=[citation],
        cited_indexes=[1],
        provider="offline",
        refused=False,
        retrieval_query=question,
    )


def default_responder(question: str, history: list) -> AgentAnswer:
    refused = "stock" in question.lower()
    return make_answer(question, refused=refused)


def write_dataset(path: Path, items: list[dict]) -> Path:
    path.write_text(
        "\n".join(json.dumps(item) for item in items) + "\n", encoding="utf-8"
    )
    return path


def test_load_dataset_reads_questions_and_turns(tmp_path: Path) -> None:
    dataset = write_dataset(
        tmp_path / "questions.jsonl",
        [
            {
                "id": "spam",
                "question": "Can I use automation?",
                "answerable": True,
            },
            {
                "id": "multi",
                "turns": ["First question?", "Second question?"],
                "answerable": True,
            },
        ],
    )
    items = load_dataset(dataset)

    assert [item["id"] for item in items] == ["spam", "multi"]
    assert items[1]["turns"][-1] == "Second question?"


def test_load_dataset_rejects_malformed_json(tmp_path: Path) -> None:
    dataset = tmp_path / "bad.jsonl"
    dataset.write_text('{"id": "broken"\n', encoding="utf-8")

    with pytest.raises(ValueError, match="bad.jsonl:1"):
        load_dataset(dataset)


def test_load_dataset_requires_id_and_question(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="missing id"):
        load_dataset(write_dataset(tmp_path / "a.jsonl", [{"question": "Q?"}]))
    with pytest.raises(ValueError, match="missing question or turns"):
        load_dataset(write_dataset(tmp_path / "b.jsonl", [{"id": "x"}]))


def test_evaluate_item_passes_cited_keyword_match() -> None:
    agent = ScriptedAgent(default_responder)
    item = {
        "id": "spam",
        "question": "Can I use automation to post promotional links?",
        "answerable": True,
        "expected_paths": ["github-acceptable-use-policies.md"],
        "expected_keywords": ["promot", "automated"],
    }
    row = evaluate_item(agent, item)

    assert row["passed"] is True
    assert row["retrieval_hit"] is True
    assert row["keyword_hit"] is True
    assert row["citation_present"] is True
    assert row["refusal_correct"] is True


def test_evaluate_item_fails_missing_keyword() -> None:
    agent = ScriptedAgent(default_responder)
    item = {
        "id": "spam",
        "question": "Can I use automation to post promotional links?",
        "answerable": True,
        "expected_paths": ["github-acceptable-use-policies.md"],
        "expected_keywords": ["nonexistent-term"],
    }
    row = evaluate_item(agent, item)

    assert row["keyword_hit"] is False
    assert row["passed"] is False


def test_evaluate_item_fails_when_unanswerable_gets_answered() -> None:
    agent = ScriptedAgent(lambda question, history: make_answer(question))
    item = {
        "id": "stock",
        "question": "What is the stock option vesting schedule?",
        "answerable": False,
    }
    row = evaluate_item(agent, item)

    assert row["refused"] is False
    assert row["refusal_correct"] is False
    assert row["passed"] is False


def test_evaluate_item_accepts_correct_refusal() -> None:
    agent = ScriptedAgent(default_responder)
    item = {
        "id": "stock",
        "question": "What is the stock option vesting schedule?",
        "answerable": False,
    }
    row = evaluate_item(agent, item)

    assert row["refused"] is True
    assert row["passed"] is True


def test_ungrounded_citation_is_reported() -> None:
    def responder(question: str, history: list) -> AgentAnswer:
        citation = make_citation(index=1)
        return AgentAnswer(
            question=question,
            answer="A claim [3].",
            citations=[citation],
            cited_indexes=[3],
            provider="offline",
            refused=False,
            retrieval_query=question,
        )

    agent = ScriptedAgent(responder)
    row = evaluate_item(
        agent,
        {
            "id": "spam",
            "question": "Can I use automation?",
            "answerable": True,
            "expected_paths": ["github-acceptable-use-policies.md"],
        },
    )

    assert row["grounded_citations"] is False
    assert row["passed"] is False


def test_multi_turn_item_uses_conversation_history() -> None:
    store: list[list] = []

    def responder(question: str, history: list) -> AgentAnswer:
        store.append(history)
        return make_answer(question)

    agent = ScriptedAgent(responder)
    row = evaluate_item(
        agent,
        {
            "id": "multi",
            "turns": ["Can I use automation?", "What about promotional links?"],
            "answerable": True,
            "expected_paths": ["github-acceptable-use-policies.md"],
            "expected_keywords": ["promot"],
        },
    )

    assert row["question"] == "What about promotional links?"
    assert len(store) == 2
    assert store[0] == []
    assert store[1][0].question == "Can I use automation?"


def test_run_evaluation_reports_summary(tmp_path: Path) -> None:
    dataset = write_dataset(
        tmp_path / "questions.jsonl",
        [
            {
                "id": "spam",
                "question": "Can I use automation to post promotional links?",
                "answerable": True,
                "expected_paths": ["github-acceptable-use-policies.md"],
                "expected_keywords": ["promot", "automated"],
            },
            {
                "id": "stock",
                "question": "What is the stock option vesting schedule?",
                "answerable": False,
            },
        ],
    )
    agent = ScriptedAgent(default_responder)
    report = run_evaluation(agent, dataset)

    assert report["summary"]["total"] == 2
    assert report["summary"]["passed"] == 2
    assert report["summary"]["pass_rate"] == 1.0
    assert report["summary"]["refusal_accuracy"] == 1.0
    assert report["summary"]["citation_rate"] == 1.0
    assert "p50_latency_ms" in report["summary"]
    assert "p95_latency_ms" in report["summary"]
    assert report["corpus"]["documents"] == 4


def test_write_markdown_escapes_pipes(tmp_path: Path) -> None:
    dataset = write_dataset(
        tmp_path / "questions.jsonl",
        [{"id": "spam", "question": "Is A | B allowed?", "answerable": True}],
    )
    agent = ScriptedAgent(default_responder)
    report = run_evaluation(agent, dataset)
    output = tmp_path / "latest.md"
    write_markdown(report, output)
    text = output.read_text(encoding="utf-8")

    assert "# Policy Agent Evaluation" in text
    assert "A \\| B" in text
    assert "Passed: 1/1" in text
