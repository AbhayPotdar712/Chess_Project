#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$PROJECT_ROOT"

if [[ ! -f backend/.env ]]; then
  echo "Create backend/.env from backend/.env.example and set DATABASE_URL first." >&2
  exit 1
fi
if [[ ! -x .venv/bin/uvicorn ]]; then
  echo "Create the project virtual environment and install requirements.txt first." >&2
  exit 1
fi
if [[ ! -d frontend/node_modules ]]; then
  echo "Run npm install in frontend/ first." >&2
  exit 1
fi

brew services start postgresql@16
brew services start ollama

PYTHONPATH=backend .venv/bin/python scripts/health_check.py

.venv/bin/uvicorn app.main:app --app-dir backend --reload &
BACKEND_PID=$!
(
  cd frontend
  npm run dev
) &
FRONTEND_PID=$!

cleanup() {
  kill "$BACKEND_PID" "$FRONTEND_PID" 2>/dev/null || true
}
trap cleanup EXIT INT TERM
wait
