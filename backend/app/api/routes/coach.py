from typing import Optional

import httpx
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.core.database import settings

router = APIRouter(prefix="/api/coach", tags=["AI Chess Coach"])

OLLAMA_URL = settings.OLLAMA_URL
OLLAMA_MODEL = settings.OLLAMA_MODEL
OLLAMA_HEADERS = (
    {"Authorization": f"Bearer {settings.OLLAMA_API_KEY}"}
    if settings.OLLAMA_API_KEY
    else {}
)


class CoachRequest(BaseModel):
    question: str = Field(min_length=2, max_length=4000)
    game_context: Optional[str] = Field(default=None, max_length=12000)
    skill_level: str = Field(default="intermediate", max_length=40)


class CoachResponse(BaseModel):
    answer: str
    model: str
    provider: str = "Ollama"


SYSTEM_PROMPT = """
You are a professional chess coach.

Your job is to help the user improve their chess understanding and practical
playing strength.

Rules:
1. Explain chess ideas clearly and accurately.
2. Adapt explanations to the player's stated skill level.
3. When analyzing a position, distinguish tactical facts from strategic ideas.
4. Never invent engine evaluations, forced mates, or variations.
5. If the supplied position or game context is insufficient, say so.
6. Explain the reason behind a move, not just the move itself.
7. Prefer concrete variations when the supplied information supports them.
8. Give practical training advice at the end when appropriate.
9. Do not claim to have run Stockfish. Engine analysis is handled separately.
"""


@router.get("/status")
async def coach_status():
    """Check whether the local Ollama service and configured model are available."""
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            response = await client.get(f"{OLLAMA_URL}/api/tags", headers=OLLAMA_HEADERS)
            response.raise_for_status()
            data = response.json()

        if not isinstance(data, dict):
            raise ValueError("Ollama returned an invalid model list.")

        models = [
            item.get("name", "")
            for item in data.get("models", [])
        ]

        model_available = any(
            name == OLLAMA_MODEL or name.startswith(OLLAMA_MODEL + ":")
            for name in models
        )

        return {
            "ollama_available": True,
            "model": OLLAMA_MODEL,
            "model_available": model_available,
            "available_models": models,
        }

    except (httpx.HTTPError, ValueError):
        return {
            "ollama_available": False,
            "model": OLLAMA_MODEL,
            "model_available": False,
            "available_models": [],
        }


@router.post("/ask", response_model=CoachResponse)
async def ask_chess_coach(request: CoachRequest):
    """Ask the locally hosted language model for chess coaching."""

    user_message = (
        f"Player skill level: {request.skill_level}\n\n"
        f"Question:\n{request.question}"
    )

    if request.game_context:
        user_message += (
            "\n\nGame or position context supplied by the user:\n"
            + request.game_context
        )

    payload = {
        "model": OLLAMA_MODEL,
        "stream": False,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": user_message},
        ],
        "options": {
            "temperature": 0.35,
        },
    }

    try:
        async with httpx.AsyncClient(timeout=180.0) as client:
            response = await client.post(
                f"{OLLAMA_URL}/api/chat",
                json=payload,
                headers=OLLAMA_HEADERS,
            )

        if response.status_code == 404:
            raise HTTPException(
                status_code=503,
                detail=(
                    f"Ollama model '{OLLAMA_MODEL}' is not installed. "
                    f"Download it using: ollama pull {OLLAMA_MODEL}"
                ),
            )

        response.raise_for_status()
        try:
            result = response.json()
        except ValueError as error:
            raise HTTPException(
                status_code=502,
                detail="The local AI service returned malformed JSON.",
            ) from error

        if not isinstance(result, dict):
            raise HTTPException(
                status_code=502,
                detail="The local AI service returned an unexpected response.",
            )

        message = result.get("message")
        answer = message.get("content", "").strip() if isinstance(message, dict) and isinstance(message.get("content"), str) else ""

        if not answer:
            raise HTTPException(
                status_code=502,
                detail="The local AI model returned an empty response.",
            )

        return CoachResponse(
            answer=answer,
            model=OLLAMA_MODEL,
        )

    except HTTPException:
        raise

    except httpx.TimeoutException:
        raise HTTPException(
            status_code=504,
            detail="The local AI model took too long to respond.",
        )

    except httpx.ConnectError:
        raise HTTPException(
            status_code=503,
            detail="Ollama is unreachable. Check OLLAMA_URL and, for Ollama Cloud, configure OLLAMA_API_KEY.",
        )

    except httpx.HTTPError:
        raise HTTPException(
            status_code=502,
            detail="Local AI service returned an unsuccessful response.",
        )
