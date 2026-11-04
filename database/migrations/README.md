# Database migrations

Apply SQL migrations in numeric order using the PostgreSQL client that matches the server major version. Back up the database first. Migration 003 creates the singleton settings row used by the Settings page and scheduled Chess.com sync. Migration 004 adds support for the 1-minute and 5-minute sync interval choices.

For a configured local `.env`, from the repository root:

```sh
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/migrations/001_analysis_fields_and_indexes.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/migrations/002_unique_opening_identity.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/migrations/003_automatic_sync_settings.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/migrations/004_sync_interval_options.sql
```

If the URL uses SQLAlchemy's `postgresql+psycopg://` scheme, use the equivalent `postgresql://` URL with `psql`.

To preview opening links before a backfill:

```sh
PYTHONPATH=backend .venv/bin/python scripts/classify_unlinked_openings.py
```

The preview rolls back. Pass `--apply` only after reviewing the output and ensuring a current backup exists.

Check configured local dependencies with:

```sh
PYTHONPATH=backend .venv/bin/python scripts/health_check.py
```

Create a matching-version custom-format database backup with:

```sh
PYTHONPATH=backend .venv/bin/python scripts/backup_database.py
```

To restore a backup, restore into a new empty database first and verify it before switching the application configuration:

```sh
createdb chess_restore_check
pg_restore --dbname=chess_restore_check data/backups/<backup-file>.dump
```
