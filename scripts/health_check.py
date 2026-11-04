"""Check configured PostgreSQL, Stockfish, and local Ollama services."""

import sys

import httpx
from sqlalchemy import text

from app.core.database import engine, settings
from app.services.stockfish import get_stockfish_path


def main() -> int:
    results: dict[str, str] = {}
    try:
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
        results["PostgreSQL"] = "available"
    except Exception:
        results["PostgreSQL"] = "unavailable"

    try:
        results["Stockfish"] = f"available ({get_stockfish_path()})"
    except FileNotFoundError:
        results["Stockfish"] = "unavailable"

    try:
        response = httpx.get(f"{settings.OLLAMA_URL}/api/tags", timeout=5.0)
        response.raise_for_status()
        names = [model.get("name", "") for model in response.json().get("models", [])]
        available = any(name == settings.OLLAMA_MODEL or name.startswith(settings.OLLAMA_MODEL + ":") for name in names)
        results["Ollama"] = "available" if available else f"running; model {settings.OLLAMA_MODEL} missing"
    except (httpx.HTTPError, ValueError):
        results["Ollama"] = "unavailable"

    for service, status in results.items():
        print(f"{service}: {status}")

    return 0 if results["PostgreSQL"] == "available" and "available" in results["Stockfish"] else 1


if __name__ == "__main__":
    sys.exit(main())
