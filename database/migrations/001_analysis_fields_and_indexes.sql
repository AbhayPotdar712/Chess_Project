BEGIN;

ALTER TABLE engine_evaluations
    ADD COLUMN IF NOT EXISTS score_after_cp INTEGER,
    ADD COLUMN IF NOT EXISTS cp_loss INTEGER,
    ADD COLUMN IF NOT EXISTS move_quality VARCHAR(30),
    ADD COLUMN IF NOT EXISTS mate_after_in INTEGER;

CREATE INDEX IF NOT EXISTS ix_games_white_played_at
    ON games (white_player_id, played_at DESC);
CREATE INDEX IF NOT EXISTS ix_games_black_played_at
    ON games (black_player_id, played_at DESC);
CREATE INDEX IF NOT EXISTS ix_games_opening_id
    ON games (opening_id);
CREATE INDEX IF NOT EXISTS ix_evaluations_move_evaluated_at
    ON engine_evaluations (move_id, evaluated_at DESC);

COMMIT;
