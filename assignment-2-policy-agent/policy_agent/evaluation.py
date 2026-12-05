"""Evaluation harness for the grounded policy agent."""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterable

from .agent import AgentAnswer, Conversation, PolicyAgent
from .config import PROJECT_DIR

DEFAULT_DATASET = PROJECT_DIR / "eval" / "questions.jsonl"
DEFAULT_RESULTS_DIR = PROJECT_DIR / "eval" / "results"


def load_dataset(path: Path) -> list[dict]:
    items: list[dict] = []
    with path.open(encoding="utf-8") as handle:
        for line_number, line in enumerate(handle, start=1):
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            try:
                item = json.loads(line)
            except json.JSONDecodeError as exc:
                raise ValueError(f"{path}:{line_number}: {exc}") from exc
            if "id" not in item:
                raise ValueError(f"{path}:{line_number}: missing id")
            if "turns" not in item and "question" not in item:
                raise ValueError(f"{path}:{line_number}: missing question or turns")
            items.append(item)
    return items


def _ask(agent: PolicyAgent, item: dict) -> AgentAnswer:
    if "turns" in item:
        conversation = Conversation(agent)
        answer: AgentAnswer | None = None
        for turn in item["turns"]:
            answer = conversation.ask(turn)
        assert answer is not None
        return answer
    return agent.ask(item["question"])


def evaluate_item(agent: PolicyAgent, item: dict) -> dict:
    answer = _ask(agent, item)
    expected_answerable = bool(item.get("answerable", True))
    cited = [citation for citation in answer.citations if citation.cited]

    citation_present = bool(cited)
    expected_paths = [str(value).lower() for value in item.get("expected_paths", [])]
    retrieval_hit = (
        any(
            expected in citation.path.lower()
            for expected in expected_paths
            for citation in cited
        )
        if expected_paths
        else True
    )
    keywords = [str(value).lower() for value in item.get("expected_keywords", [])]
    keyword_hit = (
        any(keyword in answer.answer.lower() for keyword in keywords)
        if keywords
        else True
    )
    refusal_correct = answer.refused == (not expected_answerable)
    grounded = all(1 <= index <= len(answer.citations) for index in answer.cited_indexes)

    passed = refusal_correct and grounded
    if expected_answerable:
        passed = passed and citation_present and retrieval_hit and keyword_hit

    return {
        "id": item["id"],
        "question": item.get("question") or item["turns"][-1],
        "turns": item.get("turns"),
        "answerable": expected_answerable,
        "refused": answer.refused,
        "refusal_correct": refusal_correct,
        "cited_indexes": answer.cited_indexes,
        "cited_paths": [citation.path for citation in cited],
        "citation_present": citation_present,
        "retrieval_hit": retrieval_hit,
        "keyword_hit": keyword_hit,
        "grounded_citations": grounded,
        "provider": answer.provider,
        "warning": answer.warning,
        "latency_ms": round(answer.retrieval_ms + answer.answer_ms, 2),
        "answer": answer.answer,
        "passed": passed,
    }


def _rate(values: Iterable[bool]) -> float:
    values = list(values)
    return round(sum(1 for value in values if value) / len(values), 4) if values else 0.0


def _display_path(path: Path) -> str:
    try:
        return path.resolve().relative_to(PROJECT_DIR).as_posix()
    except ValueError:
        return str(path)


def _percentile(values: list[float], fraction: float) -> float:
    if not values:
        return 0.0
    ordered = sorted(values)
    index = min(len(ordered) - 1, int(round((len(ordered) - 1) * fraction)))
    return round(ordered[index], 2)


def run_evaluation(
    agent: PolicyAgent,
    dataset_path: Path = DEFAULT_DATASET,
) -> dict:
    items = load_dataset(dataset_path)
    rows = [evaluate_item(agent, item) for item in items]

    answerable = [row for row in rows if row["answerable"]]
    unanswerable = [row for row in rows if not row["answerable"]]
    latencies = [float(row.get("latency_ms", 0.0)) for row in rows]
    summary = {
        "total": len(rows),
        "answerable": len(answerable),
        "unanswerable": len(unanswerable),
        "passed": sum(1 for row in rows if row["passed"]),
        "pass_rate": _rate(row["passed"] for row in rows),
        "refusal_accuracy": _rate(row["refusal_correct"] for row in rows),
        "citation_rate": _rate(row["citation_present"] for row in answerable),
        "retrieval_hit_rate": _rate(row["retrieval_hit"] for row in answerable),
        "keyword_rate": _rate(row["keyword_hit"] for row in answerable),
        "grounded_citation_rate": _rate(
            row["grounded_citations"] for row in rows
        ),
        "p50_latency_ms": _percentile(latencies, 0.50),
        "p95_latency_ms": _percentile(latencies, 0.95),
    }

    store_stats = agent.store.stats()
    return {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "dataset": _display_path(dataset_path),
        "provider": agent.provider_name,
        "model": agent.settings.model,
        "corpus": {
            "documents": store_stats.get("documents"),
            "chunks": store_stats.get("chunks"),
            "source_repo": store_stats.get("source_repo"),
            "source_sha256": store_stats.get("source_sha256"),
            "built_at": store_stats.get("built_at"),
        },
        "summary": summary,
        "items": rows,
    }


def _escape(value: str) -> str:
    return value.replace("|", "\\|").replace("\n", " ")


def write_markdown(report: dict, path: Path) -> None:
    summary = report["summary"]
    lines = [
        "# Policy Agent Evaluation",
        "",
        f"- Provider: `{report['provider']}`",
        f"- Model: `{report['model']}`",
        f"- Corpus: {report['corpus']['documents']} documents, "
        f"{report['corpus']['chunks']} chunks",
        f"- Dataset: `{report['dataset']}`",
        "",
        "## Summary",
        "",
        f"- Passed: {summary['passed']}/{summary['total']} "
        f"({summary['pass_rate'] * 100:.1f}%)",
        f"- Refusal accuracy: {summary['refusal_accuracy'] * 100:.1f}%",
        f"- Citation rate (answerable): {summary['citation_rate'] * 100:.1f}%",
        f"- Retrieval hit rate (answerable): "
        f"{summary['retrieval_hit_rate'] * 100:.1f}%",
        f"- Keyword rate (answerable): {summary['keyword_rate'] * 100:.1f}%",
        f"- Grounded citation rate: "
        f"{summary['grounded_citation_rate'] * 100:.1f}%",
        f"- Latency (P50 / P95): {summary.get('p50_latency_ms', 0.0):.2f} ms / "
        f"{summary.get('p95_latency_ms', 0.0):.2f} ms",
        "",
        "## Cases",
        "",
        "| # | Question | Answerable | Refused | Retrieval | Keywords | Pass |",
        "|---|---|---|---|---|---|---|",
    ]
    for index, row in enumerate(report["items"], start=1):
        question = _escape(row["question"])
        if len(question) > 70:
            question = question[:67] + "..."
        lines.append(
            f"| {index} | {question} | {row['answerable']} | "
            f"{row['refused']} | {row['retrieval_hit']} | "
            f"{row['keyword_hit']} | {row['passed']} |"
        )

    lines.extend(["", "## Cited Sources", ""])
    for row in report["items"]:
        if not row["cited_paths"]:
            continue
        lines.append(f"### {row['id']}")
        lines.append("")
        for cited_path in row["cited_paths"]:
            lines.append(f"- `{cited_path}`")
        lines.append("")

    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines).rstrip() + "\n", encoding="utf-8")


def write_reports(
    report: dict,
    json_path: Path | None = None,
    markdown_path: Path | None = None,
) -> None:
    if json_path is not None:
        json_path.parent.mkdir(parents=True, exist_ok=True)
        json_path.write_text(
            json.dumps(report, indent=2, ensure_ascii=False) + "\n",
            encoding="utf-8",
        )
    if markdown_path is not None:
        write_markdown(report, markdown_path)
