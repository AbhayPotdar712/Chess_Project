# Chess Intelligence

Local chess analytics and coaching with FastAPI, PostgreSQL, Stockfish, React, and Ollama.

**Copyright © 2026 The_Morningstar07. All rights reserved.**

## Local setup

1. Install Python 3.12, Node.js 22, PostgreSQL 16, Stockfish, and Ollama. PostgreSQL, Stockfish, and Ollama are external runtime services; `requirements.txt` installs Python packages only. Frontend packages are pinned in `frontend/package-lock.json`.
2. Copy `backend/.env.example` to `backend/.env` and set `DATABASE_URL` to your local PostgreSQL database. Adjust `OLLAMA_URL`, `OLLAMA_MODEL`, and `STOCKFISH_PATH` if your local installs differ.
3. Set up project dependencies:

   ```sh
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   cd frontend && npm ci && cd ..
   ```

4. Create the database tables if starting from an empty database:

   ```sh
   PYTHONPATH=backend .venv/bin/python backend/create_tables.py
   ```

5. Apply numbered SQL migrations in `database/migrations/` in order after taking a backup. See [migration and backup instructions](database/migrations/README.md).
6. Start the backend from the project root:

   ```sh
   source .venv/bin/activate
   uvicorn app.main:app --app-dir backend --reload
   ```

7. Start the frontend in another terminal:

   ```sh
   cd frontend
   npm install
   npm run dev
   ```

The API docs are at `http://localhost:8000/docs`; Vite normally serves the UI at `http://localhost:5173`.

After setup, `scripts/start_local.sh` starts PostgreSQL, Ollama, the API, and the frontend in one terminal. Stop the foreground processes with Ctrl+C.

## Free hosted deployment

See [the free deployment guide](docs/FREE_DEPLOYMENT.md) for Cloudflare Pages, Render, and Supabase setup, including their free-tier limits and optional Ollama Cloud configuration.

## Chess.com sync and settings

Open **Settings** in the application to set the Chess.com username and automatic sync interval (including 1-minute and 5-minute options). Automatic sync checks the latest two monthly archives and safely skips games already imported. The API must stay running for scheduled syncs; the Settings page also supports a manual **Sync now**. Imported game lists and analytics refresh in the app every minute while open. Chess.com provides monthly archives, so updates are periodic rather than instant push notifications. Apply database migrations `003_automatic_sync_settings.sql` and `004_sync_interval_options.sql`.

## Opening reference and backfill

Opening matching uses the local CC0 Lichess ECO dataset under `data/reference/eco/`. New imports classify automatically. To preview classifications for unlinked games, use `scripts/classify_unlinked_openings.py`; add `--apply` only after reviewing the preview and creating a backup. Unmatched games stay unclassified.

## Checks

```sh
PYTHONPATH=backend .venv/bin/python -m pytest backend/tests -q
cd frontend && npm run lint && npm run build
```

Stockfish scores use White's perspective. Accuracy and move-quality figures are project heuristics; see the API response notes and UI labels for sample sizes and thresholds. AI Coach output is explanatory and should not replace legal-move validation or engine analysis.

The local opening reference is CC0. Stockfish is GPL-3.0-only; check its obligations and the licenses for the chosen model and dependencies before redistributing the application.
