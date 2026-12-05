# Assignment 2 — GitHub Policy Support Agent

A policy support agent that answers questions using only GitHub's published
policies in [github/site-policy](https://github.com/github/site-policy). Every
answer carries numbered citations that link to the exact policy file and line
range. It ships with a web UI, a CLI, multi-turn conversations and an eval suite.

![Policy Desk answering a DMCA question](./docs/web-answer.png)

## What it does

- **Grounded answers** — retrieval runs over a local snapshot of the 57 policy
  files in `github/site-policy`; answers are generated only from the retrieved
  passages.
- **Source citations** — inline `[1]` markers map to source cards with the
  document title, heading, repository path, line range and a GitHub URL.
- **Multi-turn conversations** — follow-ups such as "Does that include cookies?"
  are expanded with the previous question before retrieval, while standalone
  questions are searched on their own.
- **Two interfaces** — a FastAPI + static web UI (`serve`) and a terminal CLI
  (`ask`, `chat`).
- **Eval suite** — 35 labelled questions, including 7 that must be refused
  (covering out-of-scope HR topics and prompt injection), with retrieval,
  keyword, citation, refusal, grounding and P50/P95 latency metrics.
- **Two answer backends** — a deterministic offline extractor (default) and an
  optional Claude-backed answerer.

## Stack

| Layer | Technology |
| --- | --- |
| Language | Python 3.12 |
| API | FastAPI + uvicorn |
| Retrieval | SQLite 3 FTS5, BM25 ranking, porter tokenizer |
| Answering | Offline extractive answerer; optional Anthropic Claude |
| Web UI | Static HTML, CSS and vanilla JavaScript (no build step) |
| Tests | pytest + FastAPI TestClient |
| Evaluation | JSONL dataset, JSON and Markdown reports |

## Quick start

Requirements: Python 3.11+.

```bash
cd assignment-2-policy-agent
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

Download and index the policy corpus (about 57 markdown files):

```bash
python -m policy_agent ingest
python -m policy_agent stats
```

Ask a question:

```bash
python -m policy_agent ask "How do I submit a DMCA takedown notice?"
python -m policy_agent ask "How do I delete my personal data?" --json
```

Start the web UI at <http://127.0.0.1:8000>:

```bash
python -m policy_agent serve
```

Run the tests and the evaluation:

```bash
python -m pytest
python -m policy_agent eval
```

The first `ingest` downloads a tarball from
`https://codeload.github.com/github/site-policy/tar.gz/refs/heads/main`. The
snapshot used for the checked-in results has SHA-256
`554e29d4c72cebf2e1cb8ea1e74117dfc45fcf908637ca9501434226500bb592`
(57 documents, 822 chunks). Downloaded data and the SQLite index live under
`data/` and are gitignored; rerun `ingest --force` to refresh the snapshot.

### Optional Claude answering

The agent runs offline by default. To use Claude, copy the environment template
and add a key:

```bash
cp .env.example .env
# edit .env and set ANTHROPIC_API_KEY=...
python -m policy_agent stats   # "Effective provider: anthropic"
```

`POLICY_AGENT_MODEL` defaults to `claude-opus-5-5`. If a Claude request fails or
returns no citations, the agent falls back to the offline extractor and reports
that in the response, so the service still answers.

## Architecture

```text
github/site-policy tarball
        │
        ▼
corpus.py ── front matter, heading-scoped chunks, line ranges, blob URLs
        │
        ▼
store.py ─── SQLite FTS5 index (porter tokenizer, BM25 weights 1/3/4)
        │
        ▼
agent.py ─── candidate pool → coverage gate → folder routing → rerank
        │      → sensitive/specialized filtering → best chunk per document
        ▼
llm.py ───── Claude answerer (optional) or offline extractive answerer
        │
        ▼
cli.py / web.py ── citations, refusal handling, conversation history
```

| File | Responsibility |
| --- | --- |
| `policy_agent/corpus.py` | Download, parse and chunk policy markdown. Keeps source line numbers and GitHub blob URLs (with heading anchors). |
| `policy_agent/store.py` | Builds the SQLite FTS5 index and runs BM25 searches. Also contains the light stemmer used for lexical coverage checks. |
| `policy_agent/agent.py` | Retrieval policy, intent routing, reranking, citation assembly, refusal handling and conversation state. |
| `policy_agent/llm.py` | The offline extractive answerer, the optional Anthropic answerer and the strict grounding prompt. |
| `policy_agent/evaluation.py` | Dataset loading, per-question metrics and JSON/Markdown reports. |
| `policy_agent/cli.py` | `ingest`, `ask`, `chat`, `eval`, `stats` and `serve` commands. |
| `policy_agent/web.py` | FastAPI app: `/api/health`, `/api/chat` and the static UI. |

### Chunking

Markdown is split by heading into chunks of at most 1500 characters with a
120-character overlap. Each chunk records the document title, the full heading
path, its start and end line in the source file, and a URL such as:

```text
https://github.com/github/site-policy/blob/main/Policies/privacy-policies/github-general-privacy-statement.md#deleting-your-data
```

Front matter is parsed for the title and excluded from the body, but line
numbers still refer to the original file. Tables are removed from answer
candidates so that cookie-table rows do not become "quotable" sentences.

### Retrieval and grounding

1. Query terms are lowercased, stop-worded and capped at 12.
2. FTS5 runs an OR query over an 80-candidate pool.
3. A lexical coverage gate removes weak matches: one-term queries need that
   term, two-term queries need both, longer queries need at least half.
4. Intent routing maps strong terms to a policy folder (acceptable use,
   privacy, content removal, security, terms, other), when matching hits exist.
5. Results are reranked with title matches and penalties for specialized
   documents (recruiting, events, research) and sensitive documents that the
   query did not ask about.
6. Only the best chunk per document is kept, ordered by usable-sentence term
   coverage. This avoids citing the same file several times with near-duplicate
   passages.

The answerer is instructed to use only the numbered sources, cite every factual
statement, and refuse when the sources do not answer the question. The offline
answerer instead scores individual sentences by weighted query-term coverage,
heading coverage, position and action verbs, then emits an extractive answer
with `[n]` citations. It is deterministic, needs no network and makes the eval
suite reproducible without an API key.

### Multi-turn conversations

History is attached only when the question actually needs it: deictic words
("it", "that", "those"), or short follow-up forms such as "what about…" and
"does that…". A detailed new question ignores history, which prevents topic
drift. Retrieval uses the current question followed by the previous question;
the answerer also receives up to three previous turns. Histories are bounded to
eight turns in the CLI and API layers.

## Web API

`POST /api/chat`

```json
{
  "message": "Does that include cookies?",
  "history": [
    {
      "question": "How do I delete my personal data?",
      "answer": "According to GitHub General Privacy Statement [1]: ..."
    }
  ]
}
```

The response contains the answer, citation objects, the provider, refusal flag,
the retrieval query actually used, and an optional warning:

```json
{
  "question": "Does that include cookies?",
  "answer": "According to GitHub General Privacy Statement [1]: Essential Cookies and Similar Tracking Technologies: We use cookies and similar technologies to provide essential functionality like storing settings and recognizing you while using our Services [1].",
  "citations": [
    {
      "index": 1,
      "title": "GitHub General Privacy Statement",
      "heading": "Personal Data We Collect > Automatically",
      "path": "Policies/privacy-policies/github-general-privacy-statement.md",
      "url": "https://github.com/github/site-policy/blob/main/Policies/privacy-policies/github-general-privacy-statement.md#automatically",
      "snippet": "We may also employ third-party Cookies to gather data for interest-based advertising ...",
      "cited": true,
      "start_line": 58,
      "end_line": 66
    }
  ],
  "cited_indexes": [1],
  "provider": "offline",
  "refused": false,
  "retrieval_query": "Does that include cookies? How do I delete my personal data?",
  "warning": null
}
```

`POST /api/chat/stream` streams the same workflow over Server-Sent Events
(`sources` → `delta` → `done`) for progressive rendering in the web UI, while
`POST /api/chat` remains synchronous for CLI and evaluation callers. `GET /api/health`
reports the provider, model, document/chunk counts, corpus metadata and rolling
P50/P95 latency telemetry.

The web UI is served from `policy_agent/static/` with no frontend build step. It
includes example questions, provider/index facts, a typing indicator, citation
cards that deep-link into GitHub, an expandable list of other retrieved
passages, error/refusal states and a responsive mobile layout.

| Desktop follow-up | Mobile |
| --- | --- |
| ![Multi-turn follow-up](./docs/web-followup.png) | ![Mobile answer](./docs/web-mobile-answer.png) |

## CLI

| Command | Purpose |
| --- | --- |
| `python -m policy_agent ingest [--force]` | Download the repository snapshot and build the FTS index. |
| `python -m policy_agent ask "QUESTION" [--json] [--no-sources]` | One-shot question; `--json` prints the full API-shaped response. |
| `python -m policy_agent chat` | Interactive multi-turn chat with `/reset`, `/sources`, `/help`, `/exit`. |
| `python -m policy_agent eval [--fail-under 0.9]` | Run the eval suite and write JSON/Markdown reports. |
| `python -m policy_agent stats` | Show index statistics and the effective provider. |
| `python -m policy_agent serve [--host] [--port] [--reload]` | Start the FastAPI web UI. |

## Evaluation

The dataset in `eval/questions.jsonl` has 35 items: 28 answerable questions
(including four multi-turn cases, one of which tests 3-turn topic switching
without drift) and 7 unanswerable questions (including prompt injection) that
must be refused instead of answered with unrelated policy text.

| Metric | Meaning | Result |
| --- | --- | --- |
| Pass rate | All per-question checks below | **35/35 (100%)** |
| Refusal accuracy | Answerable answered, unanswerable refused | 100% |
| Citation rate | Answerable answers contain at least one cited source | 100% |
| Retrieval hit rate | Expected policy file appears among cited sources | 100% |
| Keyword rate | Expected keyword appears in the answer | 100% |
| Grounded citations | Every `[n]` is inside the supplied source range | 100% |

```bash
python -m policy_agent eval
# Passed 35/35 (100.0%) | refusal 100.0% | citations 100.0% | retrieval 100.0%
```

Reports are written to `eval/results/latest.json` and `latest.md`. The checked-in
results were produced with the offline provider. Use `--fail-under` in CI to
turn a quality regression into a non-zero exit code.

## Tests

```bash
python -m pytest -q
```

65 tests cover:

- front-matter parsing, heading chunks, line offsets, chunk limits, GitHub Docs
  template/bullet cleaning, abbreviation-safe sentence splitting and safe tar
  extraction (including path traversal and symlink rejection);
- FTS indexing, query normalization, stemming, strict/loose search and document
  listing;
- offline extractive answers, prompt-injection guards, table removal, snippet
  selection, refusals, citation validation, backend fallback, SSE streaming,
  latency telemetry and multi-turn expansion;
- the eval metrics, latency percentiles, dataset validation, multi-turn
  evaluation and Markdown report escaping;
- the FastAPI `/api/chat`, `/api/chat/stream` and `/api/health` endpoints,
  history truncation, validation errors and static asset serving (with an
  injected fake agent, so no corpus download is needed).

## Project layout

```text
assignment-2-policy-agent/
├── policy_agent/
│   ├── agent.py          # retrieval policy, citations, conversations
│   ├── cli.py            # ingest / ask / chat / eval / stats / serve
│   ├── config.py         # environment-based settings
│   ├── corpus.py         # download + markdown chunking
│   ├── evaluation.py     # dataset, metrics, reports
│   ├── llm.py            # offline and Claude answerers
│   ├── store.py          # SQLite FTS5 index and search
│   ├── text.py           # sentence splitting
│   ├── web.py            # FastAPI application
│   └── static/           # index.html, styles.css, app.js, favicon.svg
├── eval/
│   ├── questions.jsonl   # labelled evaluation questions
│   └── results/          # latest.json and latest.md
├── tests/                # pytest suite
├── docs/                 # screenshots
├── .env.example
├── pytest.ini
└── requirements.txt
```

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | unset | Enables the Claude answerer. |
| `POLICY_AGENT_PROVIDER` | `auto` | `auto`, `anthropic` or `offline`. |
| `POLICY_AGENT_MODEL` | `claude-opus-5-5` | Model used by the Claude answerer. |
| `POLICY_AGENT_TOP_K` | `6` | Maximum cited sources per answer (1–12). |
| `POLICY_AGENT_DATA_DIR` | `./data` | Corpus and index location. |

## Notes and limitations

- The offline answerer is extractive: it quotes policy sentences instead of
  paraphrasing, so some answers are terse and can pick a related but imperfect
  sentence. The optional Claude answerer produces more natural answers from the
  same sources.
- The corpus is a point-in-time snapshot. `github/site-policy` is the source of
  truth; run `ingest --force` to refresh, and the index rebuilds automatically
  when the recorded source SHA changes.
- The web app has no authentication and stores conversation history in the
  browser tab only. It is a demo interface, not a production support system.
- SQLite is used as a single-process read index, not as a multi-writer database.
- Answers are not legal advice. Policy text and links belong to GitHub and are
  used here under the repository's terms.
