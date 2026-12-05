"""FastAPI web interface for the policy support agent."""

from __future__ import annotations

from contextlib import asynccontextmanager
import json
from pathlib import Path
from typing import Iterator

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .agent import PolicyAgent
from .config import Settings
from .llm import Turn

STATIC_DIR = Path(__file__).resolve().parent / "static"


class ChatTurn(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    answer: str = Field(default="", max_length=8000)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    history: list[ChatTurn] = Field(default_factory=list, max_length=12)


def create_app(agent: PolicyAgent | None = None) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI):
        if app.state.agent is None:
            app.state.agent = PolicyAgent(Settings.from_env())
        yield

    app = FastAPI(
        title="GitHub Policy Desk",
        description="Grounded question answering over github/site-policy.",
        version="0.1.0",
        lifespan=lifespan,
    )
    app.state.agent = agent

    @app.get("/api/health")
    def health() -> dict:
        current: PolicyAgent = app.state.agent
        stats = current.store.stats()
        telemetry_fn = getattr(current, "telemetry_summary", None)
        return {
            "status": "ok",
            "provider": current.provider_name,
            "model": current.settings.model,
            "documents": stats.get("documents", 0),
            "chunks": stats.get("chunks", 0),
            "source_repo": stats.get("source_repo"),
            "source_branch": stats.get("source_branch"),
            "built_at": stats.get("built_at"),
            "warning": current.init_warning,
            "telemetry": telemetry_fn() if callable(telemetry_fn) else None,
        }

    @app.post("/api/chat")
    def chat(request: ChatRequest) -> dict:
        current: PolicyAgent = app.state.agent
        history = [
            Turn(question=turn.question, answer=turn.answer)
            for turn in request.history[-8:]
        ]
        try:
            answer = current.ask(request.message, history)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        return answer.to_dict()

    @app.post("/api/chat/stream")
    def chat_stream(request: ChatRequest) -> StreamingResponse:
        current: PolicyAgent = app.state.agent
        history = [
            Turn(question=turn.question, answer=turn.answer)
            for turn in request.history[-8:]
        ]
        try:
            stream_fn = getattr(current, "ask_stream", None)
            if callable(stream_fn):
                events = stream_fn(request.message, history)
            else:
                answer = current.ask(request.message, history)
                events = iter(
                    [
                        {"type": "delta", "text": answer.answer},
                        {"type": "done", "result": answer.to_dict()},
                    ]
                )
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

        def encode_sse() -> Iterator[str]:
            for event in events:
                yield f"data: {json.dumps(event, ensure_ascii=False)}\n\n"

        return StreamingResponse(
            encode_sse(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "X-Accel-Buffering": "no",
            },
        )

    @app.get("/")
    def index() -> FileResponse:
        return FileResponse(STATIC_DIR / "index.html")

    app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")
    return app


app = create_app()
