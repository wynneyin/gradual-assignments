from __future__ import annotations

import json
from types import SimpleNamespace

from fastapi.testclient import TestClient

from policy_agent.agent import AgentAnswer, Citation
from policy_agent.web import create_app


class FakeStore:
    def stats(self) -> dict:
        return {
            "documents": 4,
            "chunks": 12,
            "source_repo": "github/site-policy",
            "source_branch": "main",
            "built_at": "2026-01-01T00:00:00+00:00",
        }


class FakeAgent:
    def __init__(self, error: Exception | None = None):
        self.settings = SimpleNamespace(model="test-model")
        self.store = FakeStore()
        self.provider_name = "offline"
        self.init_warning = None
        self.error = error
        self.calls: list[tuple[str, list]] = []

    def ask(self, question: str, history=None) -> AgentAnswer:
        self.calls.append((question, list(history or [])))
        if self.error is not None:
            raise self.error
        citation = Citation(
            index=1,
            title="Sample Privacy Statement",
            heading="Deleting your data",
            path="Policies/privacy-policies/sample-privacy.md",
            url="https://github.com/github/site-policy/blob/main/Policies/privacy-policies/sample-privacy.md",
            snippet="You can delete your personal data from your account settings.",
            cited=True,
            start_line=10,
            end_line=12,
        )
        return AgentAnswer(
            question=question,
            answer="You can delete your personal data [1].",
            citations=[citation],
            cited_indexes=[1],
            provider="offline",
            refused=False,
            retrieval_query=question,
        )


def make_client(agent: FakeAgent) -> TestClient:
    return TestClient(create_app(agent=agent))


def test_health_reports_index_and_provider() -> None:
    with make_client(FakeAgent()) as client:
        response = client.get("/api/health")

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["provider"] == "offline"
    assert body["documents"] == 4
    assert body["chunks"] == 12
    assert body["source_repo"] == "github/site-policy"
    assert body["warning"] is None


def test_chat_returns_answer_with_citations() -> None:
    agent = FakeAgent()
    with make_client(agent) as client:
        response = client.post(
            "/api/chat",
            json={"message": "How do I delete my personal data?", "history": []},
        )

    assert response.status_code == 200
    body = response.json()
    assert body["answer"] == "You can delete your personal data [1]."
    assert body["citations"][0]["path"].endswith("sample-privacy.md")
    assert body["citations"][0]["cited"] is True
    assert body["refused"] is False
    assert agent.calls[0][0] == "How do I delete my personal data?"


def test_chat_passes_history_to_agent() -> None:
    agent = FakeAgent()
    with make_client(agent) as client:
        response = client.post(
            "/api/chat",
            json={
                "message": "Does that include cookies?",
                "history": [
                    {
                        "question": "How do I delete my personal data?",
                        "answer": "An answer.",
                    }
                ],
            },
        )

    assert response.status_code == 200
    history = agent.calls[0][1]
    assert len(history) == 1
    assert history[0].question == "How do I delete my personal data?"


def test_chat_keeps_only_the_last_eight_turns() -> None:
    agent = FakeAgent()
    history = [
        {"question": f"Question {index}", "answer": "Answer."} for index in range(10)
    ]
    with make_client(agent) as client:
        response = client.post(
            "/api/chat",
            json={"message": "Follow-up?", "history": history},
        )

    assert response.status_code == 200
    passed = agent.calls[0][1]
    assert len(passed) == 8
    assert passed[0].question == "Question 2"


def test_empty_message_is_rejected() -> None:
    with make_client(FakeAgent()) as client:
        response = client.post("/api/chat", json={"message": ""})

    assert response.status_code == 422


def test_agent_value_error_becomes_422() -> None:
    with make_client(FakeAgent(error=ValueError("Question must not be empty."))) as client:
        response = client.post("/api/chat", json={"message": "Hello"})

    assert response.status_code == 422
    assert response.json()["detail"] == "Question must not be empty."


def test_index_and_static_assets_are_served() -> None:
    with make_client(FakeAgent()) as client:
        index = client.get("/")
        script = client.get("/static/app.js")
        styles = client.get("/static/styles.css")
        favicon = client.get("/static/favicon.svg")

    assert index.status_code == 200
    assert "Policy Desk" in index.text
    assert script.status_code == 200
    assert "sendQuestion" in script.text
    assert styles.status_code == 200
    assert "--accent" in styles.text
    assert favicon.status_code == 200


def test_chat_stream_emits_sse_events() -> None:
    agent = FakeAgent()
    with make_client(agent) as client:
        response = client.post(
            "/api/chat/stream",
            json={"message": "How do I delete my personal data?", "history": []},
        )

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/event-stream")
    payloads = [
        json.loads(line.removeprefix("data: "))
        for line in response.text.splitlines()
        if line.startswith("data: ")
    ]
    assert payloads
    assert payloads[-1]["type"] == "done"
    assert payloads[-1]["result"]["answer"] == "You can delete your personal data [1]."
