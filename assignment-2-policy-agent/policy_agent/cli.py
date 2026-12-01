"""Command line interface for the policy support agent."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from .agent import AgentAnswer, Conversation, PolicyAgent
from .config import PROJECT_DIR, Settings
from .evaluation import (
    DEFAULT_DATASET,
    DEFAULT_RESULTS_DIR,
    run_evaluation,
    write_reports,
)
from .store import PolicyStore, ensure_ready


def _print_sources(answer: AgentAnswer, limit: int = 4) -> None:
    cited = [citation for citation in answer.citations if citation.cited]
    citations = cited or answer.citations[:limit]
    if not citations:
        return
    print("\nSources:")
    for citation in citations:
        print(f"  [{citation.index}] {citation.title} — {citation.heading}")
        print(f"      {citation.path}:{citation.start_line}-{citation.end_line}")
        print(f"      {citation.url}")


def _print_answer(answer: AgentAnswer, show_sources: bool = True) -> None:
    if answer.warning:
        print(f"warning: {answer.warning}", file=sys.stderr)
    print(answer.answer)
    if show_sources:
        _print_sources(answer)


def _build_agent(settings: Settings, verbose: bool = True) -> PolicyAgent:
    agent = PolicyAgent(settings)
    if verbose:
        if agent.init_warning:
            print(f"warning: {agent.init_warning}", file=sys.stderr)
        print(
            f"Provider: {agent.provider_name} | "
            f"index: {settings.index_path}",
            file=sys.stderr,
        )
    return agent


def command_ingest(settings: Settings, args: argparse.Namespace) -> int:
    store = ensure_ready(settings, force=args.force)
    stats = store.stats()
    print(
        f"Indexed {stats['chunks']} chunks from {stats['documents']} "
        f"policy files."
    )
    print(f"Source: {stats.get('source_repo')} ({stats.get('source_branch')})")
    print(f"Index: {settings.index_path}")
    return 0


def command_stats(settings: Settings) -> int:
    store = PolicyStore(settings.index_path)
    if not store.exists():
        print("No index yet. Run: python -m policy_agent ingest")
        return 1
    stats = store.stats()
    print(json.dumps(stats, indent=2, ensure_ascii=False))
    print(f"Effective provider: {settings.effective_provider}")
    return 0


def command_ask(settings: Settings, args: argparse.Namespace) -> int:
    agent = _build_agent(settings, verbose=not args.json)
    question = " ".join(args.question).strip()
    if not question:
        print("Question must not be empty.", file=sys.stderr)
        return 2
    answer = agent.ask(question)
    if args.json:
        print(json.dumps(answer.to_dict(), indent=2, ensure_ascii=False))
    else:
        _print_answer(answer, show_sources=not args.no_sources)
    return 0


def command_chat(settings: Settings) -> int:
    agent = _build_agent(settings)
    stats = agent.store.stats()
    print(
        f"GitHub policy support agent ({agent.provider_name}, "
        f"{stats['chunks']} chunks)."
    )
    print("Ask a question, or use /reset, /sources, /help, /exit.")
    conversation = Conversation(agent)
    show_sources = True

    while True:
        try:
            question = input("\nyou> ").strip()
        except (EOFError, KeyboardInterrupt):
            print()
            return 0
        if not question:
            continue
        if question in {"/exit", "/quit"}:
            return 0
        if question == "/reset":
            conversation.reset()
            print("Conversation reset.")
            continue
        if question == "/sources":
            show_sources = not show_sources
            print(f"Sources {'on' if show_sources else 'off'}.")
            continue
        if question == "/help":
            print("/reset  clear history\n/sources  toggle source list\n/exit  quit")
            continue

        answer = conversation.ask(question)
        if answer.warning:
            print(f"warning: {answer.warning}", file=sys.stderr)
        print(f"\nagent> {answer.answer}")
        if show_sources:
            _print_sources(answer)


def command_eval(settings: Settings, args: argparse.Namespace) -> int:
    agent = _build_agent(settings)
    dataset = Path(args.dataset).expanduser() if args.dataset else DEFAULT_DATASET
    report = run_evaluation(agent, dataset)

    json_path = (
        Path(args.json_out).expanduser()
        if args.json_out
        else DEFAULT_RESULTS_DIR / "latest.json"
    )
    markdown_path = (
        Path(args.markdown_out).expanduser()
        if args.markdown_out
        else DEFAULT_RESULTS_DIR / "latest.md"
    )
    write_reports(report, json_path, markdown_path)

    summary = report["summary"]
    print(
        f"Passed {summary['passed']}/{summary['total']} "
        f"({summary['pass_rate'] * 100:.1f}%) | "
        f"refusal {summary['refusal_accuracy'] * 100:.1f}% | "
        f"citations {summary['citation_rate'] * 100:.1f}% | "
        f"retrieval {summary['retrieval_hit_rate'] * 100:.1f}%"
    )
    print(f"JSON: {json_path}")
    print(f"Markdown: {markdown_path}")

    failed = [row for row in report["items"] if not row["passed"]]
    if failed:
        print("\nFailed cases:")
        for row in failed:
            print(
                f"  - {row['id']}: refused={row['refused']} "
                f"retrieval={row['retrieval_hit']} "
                f"keywords={row['keyword_hit']} "
                f"cited={row['cited_paths']}"
            )

    if args.fail_under is not None and summary["pass_rate"] < args.fail_under:
        print(
            f"Pass rate {summary['pass_rate']:.3f} is below "
            f"--fail-under {args.fail_under:.3f}.",
            file=sys.stderr,
        )
        return 1
    return 0


def command_serve(settings: Settings, args: argparse.Namespace) -> int:
    import uvicorn

    print(f"Starting web UI at http://{args.host}:{args.port}")
    uvicorn.run(
        "policy_agent.web:app",
        host=args.host,
        port=args.port,
        reload=args.reload,
    )
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="policy-agent",
        description="Grounded question answering over github/site-policy.",
    )
    subparsers = parser.add_subparsers(dest="command", required=True)

    ingest = subparsers.add_parser("ingest", help="download and index the corpus")
    ingest.add_argument("--force", action="store_true", help="redownload and rebuild")
    ingest.set_defaults(handler=command_ingest)

    ask = subparsers.add_parser("ask", help="ask a single question")
    ask.add_argument("question", nargs="+")
    ask.add_argument("--json", action="store_true", help="print JSON response")
    ask.add_argument("--no-sources", action="store_true", help="hide source list")
    ask.set_defaults(handler=command_ask)

    chat = subparsers.add_parser("chat", help="interactive multi-turn chat")
    chat.set_defaults(handler=lambda settings, _: command_chat(settings))

    eval_parser = subparsers.add_parser("eval", help="run the evaluation suite")
    eval_parser.add_argument("--dataset", help="JSONL dataset path")
    eval_parser.add_argument("--json-out", help="JSON report path")
    eval_parser.add_argument("--markdown-out", help="Markdown report path")
    eval_parser.add_argument(
        "--fail-under",
        type=float,
        help="exit non-zero when the pass rate is below this value",
    )
    eval_parser.set_defaults(handler=command_eval)

    stats = subparsers.add_parser("stats", help="show corpus and index stats")
    stats.set_defaults(handler=lambda settings, _: command_stats(settings))

    serve = subparsers.add_parser("serve", help="run the web UI")
    serve.add_argument("--host", default="127.0.0.1")
    serve.add_argument("--port", type=int, default=8000)
    serve.add_argument("--reload", action="store_true")
    serve.set_defaults(handler=command_serve)

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    settings = Settings.from_env()
    return int(args.handler(settings, args))


if __name__ == "__main__":
    raise SystemExit(main())
