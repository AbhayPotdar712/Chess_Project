BEGIN;

ALTER TABLE app_settings
    DROP CONSTRAINT IF EXISTS app_settings_sync_interval_minutes_check;

ALTER TABLE app_settings
    ADD CONSTRAINT app_settings_sync_interval_minutes_check
    CHECK (sync_interval_minutes IN (1, 5, 15, 30, 60, 180, 360, 1440));

COMMIT;
