CREATE TABLE IF NOT EXISTS app_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    chesscom_username VARCHAR(100) NOT NULL DEFAULT 'the_morningstar07',
    auto_sync_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    sync_interval_minutes INTEGER NOT NULL DEFAULT 60 CHECK (sync_interval_minutes BETWEEN 15 AND 1440),
    last_sync_at TIMESTAMPTZ NULL,
    last_sync_status VARCHAR(20) NOT NULL DEFAULT 'never',
    last_sync_message TEXT NULL,
    games_imported_last_sync INTEGER NOT NULL DEFAULT 0
);

INSERT INTO app_settings (id, chesscom_username)
VALUES (1, 'the_morningstar07')
ON CONFLICT (id) DO NOTHING;
