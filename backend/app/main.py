from app.api.routes.coach import router as coach_router
from app.api.routes.tactics import router as tactics_router
from app.api.routes import training

import asyncio
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.database import get_db, settings
from app.services.stockfish import get_stockfish_path
from app.api.routes.players import router as players_router
from app.api.routes.games import router as games_router
from app.api.routes.analysis import router as analysis_router
from app.api.routes.reports import router as reports_router
from app.api.routes.settings import router as settings_router
from app.services.automatic_sync import automatic_sync_loop


@asynccontextmanager
async def lifespan(_: FastAPI):
    sync_task = asyncio.create_task(automatic_sync_loop())
    try:
        yield
    finally:
        sync_task.cancel()
        try:
            await sync_task
        except asyncio.CancelledError:
            pass


app = FastAPI(
    title="Chess Intelligence API",
    description="Local-first Chess Analytics and AI Coaching Platform",
    version="1.0.0",
    lifespan=lifespan,
)


app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip().rstrip("/") for origin in settings.FRONTEND_ORIGINS.split(",") if origin.strip()],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def root():
    return {
        "message": "Welcome to Chess Intelligence API",
        "status": "running"
    }


@app.get("/api/health")
def health_check(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
        database_available = True
    except Exception:
        database_available = False

    try:
        get_stockfish_path()
        stockfish_available = True
    except FileNotFoundError:
        stockfish_available = False

    return {
        "status": "healthy" if database_available and stockfish_available else "degraded",
        "service": "Chess Intelligence API",
        "components": {
            "database": "available" if database_available else "unavailable",
            "stockfish": "available" if stockfish_available else "unavailable",
            "ollama": "check /api/coach/status",
        }
    }


app.include_router(players_router)
app.include_router(games_router)
app.include_router(analysis_router)
app.include_router(reports_router)
app.include_router(training.router)

# Local Ollama AI Chess Coach
app.include_router(coach_router)

app.include_router(tactics_router)
app.include_router(settings_router)
