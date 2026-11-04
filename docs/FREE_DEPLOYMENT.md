# Free deployment guide

This deploys the React site on Cloudflare Pages, the FastAPI/Stockfish API on Render Free, and PostgreSQL on Supabase Free. The free plans have quotas and can sleep or pause; they are suitable for a hobby/demo deployment, not an uptime guarantee.

## Services and free-tier limits

- **Cloudflare Pages:** serves the built Vite frontend. Build command: `npm ci && npm run build`; output directory: `dist`; project root: `frontend`.
- **Render:** builds `backend/Dockerfile` through the included `render.yaml`. The free API sleeps after 15 minutes without incoming traffic and can take about a minute to wake. Its filesystem is temporary, so game data must live in PostgreSQL.
- **Supabase:** stores PostgreSQL data. The Free plan currently includes 500 MB database storage and can pause projects after a week of low activity. Do not use Render Free Postgres for persistent project data; its free database expires after 30 days.
- **Ollama Coach:** the local model cannot run inside the small free Render container. Ollama Cloud is usage-billed, so it is not part of this zero-cost setup. Without an inference service, the rest of the app works and the Coach reports that its model service is unavailable.

Free plans and quotas can change. Check the provider pages before creating services:
[Render Free](https://render.com/docs/free), [Supabase billing and limits](https://supabase.com/docs/guides/platform/billing-on-supabase), [Supabase project pausing](https://supabase.com/docs/guides/platform/free-project-pausing), [Cloudflare Pages limits](https://developers.cloudflare.com/pages/platform/limits/), [Ollama pricing](https://ollama.com/pricing).

## 1. Prepare the database

1. Create a Supabase account and a new Free project. Save the database password securely; do not put it in GitHub or a frontend variable.
2. In Supabase **Connect**, select the shared pooler in **session mode** and copy its connection URI. Render uses IPv4, while Supabase direct connections may require IPv6. Set SSL to required.
3. Convert the URI scheme to SQLAlchemy's psycopg driver form: `postgresql+psycopg://...`. Keep the Supabase host, port, user, database, password, and `?sslmode=require` values. URL-encode special characters in the password.
4. From a local checkout, create the base schema and apply migrations to the new empty database:

   ```sh
   export DATABASE_URL='postgresql+psycopg://USER:PASSWORD@HOST:PORT/postgres?sslmode=require'
   PYTHONPATH=backend .venv/bin/python backend/create_tables.py
   psql "${DATABASE_URL/postgresql+psycopg/postgresql}" -v ON_ERROR_STOP=1 -f database/migrations/001_analysis_fields_and_indexes.sql
   psql "${DATABASE_URL/postgresql+psycopg/postgresql}" -v ON_ERROR_STOP=1 -f database/migrations/002_unique_opening_identity.sql
   psql "${DATABASE_URL/postgresql+psycopg/postgresql}" -v ON_ERROR_STOP=1 -f database/migrations/003_automatic_sync_settings.sql
   psql "${DATABASE_URL/postgresql+psycopg/postgresql}" -v ON_ERROR_STOP=1 -f database/migrations/004_sync_interval_options.sql
   ```

   Run this only against the new empty Supabase project. These commands create schema objects; they do not copy the local development database or its games. `psql` must be installed locally. Keep the shell history and connection string private.

## 2. Deploy the API on Render

1. Sign in to Render and connect the GitHub account that can access the private `Chess_Project` repository.
2. Create a **Blueprint** from the repository's `render.yaml`. Confirm the API service uses the **Free** plan.
3. Set `DATABASE_URL` to the Supabase session-pooler URL and set `FRONTEND_ORIGINS` temporarily to `http://localhost:5173`. Leave the optional Ollama settings at their defaults if you do not have a cloud model key.
4. Wait for the first deployment. Confirm `https://<render-service>.onrender.com/api/health` returns JSON and `https://<render-service>.onrender.com/docs` loads.

The backend container installs Stockfish. The database persists outside the container. Render's free service may stop while idle; automatic background sync cannot be relied on while it is asleep, though a foreground login/manual sync request will wake the service.

## 3. Deploy the frontend on Cloudflare Pages

1. In Cloudflare, create a Pages project and connect the same GitHub repository.
2. Configure the build:
   - Root directory: `frontend`
   - Build command: `npm ci && npm run build`
   - Build output directory: `dist`
3. Add the production environment variable `VITE_API_BASE_URL=https://<render-service>.onrender.com/api` and deploy.
4. Copy the assigned `https://<project>.pages.dev` address. In Render's API environment, change `FRONTEND_ORIGINS` to that exact HTTPS origin, without a trailing slash, then redeploy the API.

## 4. Initialize and verify

Open the Pages URL, enter a public Chess.com username, and verify the dashboard, game history, opponent profile, manual refresh, and game analysis. The first API request after idle can be slow due to Render cold start. Sync/imports can also take time for players with long archives.

To enable AI Coach through Ollama Cloud later, create an Ollama API key yourself and add it only in Render's server-side environment. This is an optional paid service and is outside the zero-cost deployment:

- `OLLAMA_URL=https://ollama.com`
- `OLLAMA_MODEL=<a model available to your Ollama account>`
- `OLLAMA_API_KEY=<your key>`

Never put the key in `VITE_*`, the frontend, a committed `.env` file, or a screenshot. Ollama Cloud charges based on usage. Leave it unconfigured to keep the deployment at zero cost.

Do not send database passwords or API keys in this chat or commit them to GitHub. Enter secrets directly in the provider dashboard.

## Operational limits

- Free Render instances sleep and can be restarted. A flawless always-on service is not possible on this tier.
- Supabase can pause an inactive free database. Check its dashboard periodically and keep a separate backup; free service limits are not a backup strategy.
- The database is shared by all visitors. Game records are public Chess.com data, while the app's Settings row and automatic-sync schedule are global. Do not put private information in this deployment.
- The API has no user authentication. Anyone can request public player data and use compute-heavy features such as Stockfish analysis. Keep an eye on provider usage, and disable/restrict public access if traffic becomes abusive.
- This project has no automated backup job on the free stack. Export a Supabase backup before schema changes or important data maintenance.

## Provider documentation

- [Render Free services](https://render.com/docs/free)
- [Render Docker deployment](https://render.com/docs/docker)
- [Render health checks](https://render.com/docs/health-checks)
- [Supabase PostgreSQL connection options](https://supabase.com/docs/guides/database/connecting-to-postgres)
- [Cloudflare Pages Vite build settings](https://developers.cloudflare.com/pages/configuration/build-configuration/)
- [Ollama Cloud API](https://ollama.com/blog/coding-models)
