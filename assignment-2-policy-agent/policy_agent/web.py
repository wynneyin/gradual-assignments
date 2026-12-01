"""FastAPI web interface for the policy support agent."""

from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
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

    @app.get("/")
    def index() -> FileResponse:
        return FileResponse(STATIC_DIR / "index.html")

    app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")
    return app


app = create_app()
