# Gradual Assignments

[![Assignment 1](https://github.com/wynneyin/gradual-assignments/actions/workflows/assignment-1.yml/badge.svg)](https://github.com/wynneyin/gradual-assignments/actions/workflows/assignment-1.yml)
[![Assignment 2](https://github.com/wynneyin/gradual-assignments/actions/workflows/assignment-2.yml/badge.svg)](https://github.com/wynneyin/gradual-assignments/actions/workflows/assignment-2.yml)

Two take-home assignments, kept in one repository:

| Assignment | Directory | Summary |
| --- | --- | --- |
| 1 — Full-Stack Developer | [`assignment-1-fullstack-chat/`](./assignment-1-fullstack-chat/) | Real-time community chat with React, Node.js, GraphQL, MongoDB and Socket.IO, plus unread counts, quote replies, mentions and tests. |
| 2 — AI & Operations Automation | [`assignment-2-policy-agent/`](./assignment-2-policy-agent/) | Grounded policy support agent over `github/site-policy` with citations, multi-turn conversations, a web UI, a CLI and an eval suite. |

![Chat UI](./assignment-1-fullstack-chat/docs/chat.png)

![Policy Desk](./assignment-2-policy-agent/docs/web-answer.png)

## Original assignment briefs

The two briefs are reproduced here as provided, for context. Implementation
notes and trade-offs are in each project's README.

### Assignment 1 — Full Stack Developer Assignment

Source: [Notion brief](https://app.notion.com/p/gradual/Full-Stack-Developer-Assignment-8f1b586d55d142699266dce28a2a3a5f)

**Requirements**

You need to build basic messaging features, including frontend and backend; the
feature required in this assignment will be:

- Implement web UI according to design, don't need to 100% follow the design
- Implement essential chat feature using socket.io or other real-time messaging
  frameworks
- (optional) Implement unread count
- (optional) Implement quote reply database model and related API
- (optional) Implement mention someone
- (optional) frontend and backend unit test

**Stack Requirement**

- React.js (TypeScript)
- MongoDB
- Node.js (TypeScript)
- GraphQL

### Assignment 2 — AI & Operations Automation Assignment

Source: [Notion brief](https://gradual.notion.site/AI-Operations-Automation-Assignment-3e26c5d5c70c80ef80bfd07dbb318cc2)

You need to build a policy support agent that answers questions grounded in
GitHub's published policies: [github/site-policy](https://github.com/github/site-policy).
The requirements for this assignment are:

- Implement multi-turn conversations
- Implement source citations in answers
- Implement a CLI or web UI to interact with the agent
- Implement an eval suite

You can implement the agent with or without an agent framework.

## Assignment 1 — Full-Stack Developer

A dark three-column chat workspace built to the supplied Gradual design:
conversation list, message pane and composer, with a responsive mobile layout.

- React 18 + TypeScript + Vite
- Node.js + TypeScript + Apollo Server 5 + Express 5
- MongoDB 7 + Mongoose 8 (in-memory MongoDB is bundled for a zero-install demo)
- Socket.IO 4 with JWT-authenticated realtime delivery
- Unread counts, multi-tab read sync, quote replies (with jump-to-message), server-parsed `@mentions`, cursor history pagination and typing indicators
- 15 backend integration tests and 26 frontend tests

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
- Deterministic offline extractive answerer; optional Anthropic Claude backend; SSE streaming (`/api/chat/stream`) and P50/P95 latency telemetry
- 35-question eval suite at 35/35 (100%), plus 65 pytest tests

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
├── Makefile                       # one-command test / build / eval verification
└── .github/workflows/             # per-assignment CI
```

Each assignment is self-contained and can be run independently (or verified together from the root with `make verify`).
