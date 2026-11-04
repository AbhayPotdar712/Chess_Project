CREATE TABLE IF NOT EXISTS app_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    chesscom_username VARCHAR(100) NOT NULL DEFAULT 'the_morningstar07',
    auto_sync_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    sync_interval_minutes INTEGER NOT NULL DEFAULT 60 CHECK (sync_interval_minutes IN (1, 5, 15, 30, 60, 180, 360, 1440)),
    last_sync_at TIMESTAMPTZ NULL,
    last_sync_status VARCHAR(20) NOT NULL DEFAULT 'never',
    last_sync_message TEXT NULL,
    games_imported_last_sync INTEGER NOT NULL DEFAULT 0
);

-- create_tables.py may have created this table first. Its ORM defaults are
-- client-side defaults, so an existing table may lack database defaults and
-- contain NULL values. Add missing columns, backfill them, then enforce the
-- same defaults and constraints for both new and existing databases.
ALTER TABLE app_settings
    ADD COLUMN IF NOT EXISTS chesscom_username VARCHAR(100),
    ADD COLUMN IF NOT EXISTS auto_sync_enabled BOOLEAN,
    ADD COLUMN IF NOT EXISTS sync_interval_minutes INTEGER,
    ADD COLUMN IF NOT EXISTS last_sync_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS last_sync_status VARCHAR(20),
    ADD COLUMN IF NOT EXISTS last_sync_message TEXT,
    ADD COLUMN IF NOT EXISTS games_imported_last_sync INTEGER;

UPDATE app_settings
SET chesscom_username = COALESCE(chesscom_username, 'the_morningstar07'),
    auto_sync_enabled = COALESCE(auto_sync_enabled, FALSE),
    sync_interval_minutes = COALESCE(sync_interval_minutes, 60),
    last_sync_status = COALESCE(last_sync_status, 'never'),
    games_imported_last_sync = COALESCE(games_imported_last_sync, 0);

ALTER TABLE app_settings
    ALTER COLUMN chesscom_username SET DEFAULT 'the_morningstar07',
    ALTER COLUMN chesscom_username SET NOT NULL,
    ALTER COLUMN auto_sync_enabled SET DEFAULT FALSE,
    ALTER COLUMN auto_sync_enabled SET NOT NULL,
    ALTER COLUMN sync_interval_minutes SET DEFAULT 60,
    ALTER COLUMN sync_interval_minutes SET NOT NULL,
    ALTER COLUMN last_sync_status SET DEFAULT 'never',
    ALTER COLUMN last_sync_status SET NOT NULL,
    ALTER COLUMN games_imported_last_sync SET DEFAULT 0,
    ALTER COLUMN games_imported_last_sync SET NOT NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'app_settings'::regclass
          AND conname = 'app_settings_sync_interval_minutes_check'
    ) THEN
        ALTER TABLE app_settings
            ADD CONSTRAINT app_settings_sync_interval_minutes_check
            CHECK (sync_interval_minutes IN (1, 5, 15, 30, 60, 180, 360, 1440));
    END IF;
END
$$;

INSERT INTO app_settings (id, chesscom_username)
VALUES (1, 'the_morningstar07')
ON CONFLICT (id) DO NOTHING;
