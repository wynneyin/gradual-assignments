# Gradual Assignments

Two take-home assignments, kept in one repository:

| Assignment | Directory | Summary |
| --- | --- | --- |
| 1 — Full-Stack Developer | [`assignment-1-fullstack-chat/`](./assignment-1-fullstack-chat/) | Real-time community chat with React, Node.js, GraphQL, MongoDB and Socket.IO, plus unread counts, quote replies, mentions and tests. |
| 2 — AI & Operations Automation | [`assignment-2-policy-agent/`](./assignment-2-policy-agent/) | Grounded policy support agent over `github/site-policy` with citations, multi-turn conversations, a web UI, a CLI and an eval suite. |

![Chat UI](./assignment-1-fullstack-chat/docs/chat.png)

![Policy Desk](./assignment-2-policy-agent/docs/web-answer.png)

## Assignment 1 — Full-Stack Developer

A dark three-column chat workspace built to the supplied Gradual design:
conversation list, message pane and composer, with a responsive mobile layout.

- React 18 + TypeScript + Vite
- Node.js + TypeScript + Apollo Server 5 + Express 5
- MongoDB 7 + Mongoose 8 (in-memory MongoDB is bundled for a zero-install demo)
- Socket.IO 4 with JWT-authenticated realtime delivery
- Unread counts, quote replies and server-parsed `@mentions`
- 12 backend integration tests and 19 frontend tests

```bash
cd assignment-1-fullstack-chat
npm install
npm run dev:db    # terminal 1
npm run dev       # terminal 2, then open http://localhost:5173
```

See [`assignment-1-fullstack-chat/README.md`](./assignment-1-fullstack-chat/README.md)
for the GraphQL schema, data model, demo accounts and test details.

## Assignment 2 — AI & Operations Automation

A policy support agent that answers only from GitHub's published policies. Each
answer cites numbered sources with the policy path, heading, line range and a
GitHub link; unanswerable questions are refused. The web UI and CLI share the
same agent and session logic.

- Python 3.12, FastAPI, SQLite FTS5 (BM25, porter tokenizer)
- Heading-scoped corpus ingestion from `github/site-policy`
- Retrieval routing, coverage gating and reranking tuned for policy questions
- Deterministic offline extractive answerer; optional Anthropic Claude backend
- 29-question eval suite at 29/29, plus 55 pytest tests

```bash
cd assignment-2-policy-agent
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python -m policy_agent ingest
python -m policy_agent serve      # http://127.0.0.1:8000
python -m policy_agent eval
```

See [`assignment-2-policy-agent/README.md`](./assignment-2-policy-agent/README.md)
for the architecture, retrieval design, API contract, evaluation methodology
and limitations.

## Repository layout

```text
gradual-assignments/
├── assignment-1-fullstack-chat/   # React + GraphQL + MongoDB chat
├── assignment-2-policy-agent/     # Python policy support agent
└── .github/workflows/             # per-assignment CI
```

Each assignment is self-contained and can be run independently.
