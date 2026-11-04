BEGIN;

CREATE UNIQUE INDEX IF NOT EXISTS uq_openings_eco_name_variation
    ON openings (eco, name, (COALESCE(variation, '')));

COMMIT;
