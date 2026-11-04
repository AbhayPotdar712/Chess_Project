import math

from sqlalchemy import text
from sqlalchemy.orm import Session


PHASES = {
    "opening": {
        "label": "Opening",
        "min_move": 1,
        "max_move": 10,
    },
    "middlegame": {
        "label": "Middlegame",
        "min_move": 11,
        "max_move": 30,
    },
    "endgame": {
        "label": "Endgame",
        "min_move": 31,
        "max_move": None,
    },
}
MATE_SCORE_CP = 100_000


def calculate_accuracy(cp_losses: list[int]) -> float | None:
    """Use the project's existing custom exponential CPL accuracy metric."""
    if not cp_losses:
        return None

    scores = [
        100 * math.exp(-max(0, loss) / 150)
        for loss in cp_losses
    ]

    return round(sum(scores) / len(scores), 2)


def _score_as_cp(score_cp: int | None, mate_in: int | None) -> int | None:
    """Convert a signed mate distance to Stockfish's centipawn score scale."""
    if mate_in is not None:
        # A mate distance of zero is emitted for an already-finished position;
        # this codebase doesn't retain the winner there, so its sign is unknown.
        if mate_in == 0:
            return None
        sign = 1 if mate_in > 0 else -1
        return sign * (MATE_SCORE_CP - abs(mate_in))
    return int(score_cp) if score_cp is not None else None


def _row_cp_loss(row) -> int | None:
    """Return saved CPL, deriving it from stored mate scores when necessary."""
    if row["cp_loss"] is not None:
        return max(0, int(row["cp_loss"]))

    before = _score_as_cp(row["score_cp"], row["mate_in"])
    after = _score_as_cp(row["score_after_cp"], row["mate_after_in"])
    if before is None or after is None:
        return None

    if row["color"] == "white":
        loss = before - after
    elif row["color"] == "black":
        loss = after - before
    else:
        return None
    return max(0, loss)


def get_player_phase_analytics(
    db: Session,
    username: str,
) -> dict:
    """Calculate phase performance from saved Stockfish evaluations."""

    player = db.execute(
        text("""
            SELECT id, username
            FROM players
            WHERE LOWER(username) = LOWER(:username)
            LIMIT 1
        """),
        {"username": username},
    ).mappings().first()

    if player is None:
        raise ValueError("Player not found.")

    rows = db.execute(
        text("""
            SELECT
                g.id AS game_id,
                m.move_number,
                LOWER(m.color) AS color,
                e.cp_loss,
                e.score_cp,
                e.score_after_cp,
                e.mate_in,
                e.mate_after_in,
                e.depth
            FROM games AS g
            INNER JOIN moves AS m
                ON m.game_id = g.id
            INNER JOIN engine_evaluations AS e
                ON e.move_id = m.id
            WHERE
                (
                    LOWER(m.color) = 'white'
                    AND g.white_player_id = :player_id
                )
                OR
                (
                    LOWER(m.color) = 'black'
                    AND g.black_player_id = :player_id
                )
            ORDER BY g.id, m.ply
        """),
        {"player_id": player["id"]},
    ).mappings().all()

    phase_results = {
        key: {
            "phase": config["label"],
            "moves_analyzed": 0,
            "games_analyzed": set(),
            "cp_losses": [],
            "depths": [],
        }
        for key, config in PHASES.items()
    }

    for row in rows:
        move_number = row["move_number"]

        if move_number is None:
            continue

        if move_number <= 10:
            phase_key = "opening"
        elif move_number <= 30:
            phase_key = "middlegame"
        else:
            phase_key = "endgame"

        phase = phase_results[phase_key]

        cp_loss = _row_cp_loss(row)
        if cp_loss is None:
            continue

        phase["moves_analyzed"] += 1
        phase["games_analyzed"].add(row["game_id"])
        phase["cp_losses"].append(
            cp_loss
        )

        if row["depth"] is not None:
            phase["depths"].append(int(row["depth"]))

    phases = {}

    for key, data in phase_results.items():
        losses = data["cp_losses"]
        moves = data["moves_analyzed"]

        phases[key] = {
            "phase": data["phase"],
            "accuracy": calculate_accuracy(losses),
            "average_centipawn_loss": (
                round(sum(losses) / len(losses), 2)
                if losses else None
            ),
            "moves_analyzed": moves,
            "games_analyzed": len(data["games_analyzed"]),
            "average_engine_depth": (
                round(sum(data["depths"]) / len(data["depths"]), 2)
                if data["depths"] else None
            ),
            "available": moves > 0,
        }

    total_moves = sum(
        item["moves_analyzed"] for item in phases.values()
    )

    return {
        "username": player["username"],
        "metric": "Custom exponential CPL accuracy",
        "formula": "Average of 100 * exp(-CPL / 150)",
        "mate_score_note": (
            "Saved mate scores are converted to centipawn-equivalent scores "
            f"using a {MATE_SCORE_CP} CP mate-score constant."
        ),
        "phase_definitions": {
            "opening": "Moves 1-10",
            "middlegame": "Moves 11-30",
            "endgame": "Move 31 onward",
        },
        "total_moves_analyzed": total_moves,
        "total_games_analyzed": len({
            game_id
            for data in phase_results.values()
            for game_id in data["games_analyzed"]
        }),
        "phases": phases,
        "data_note": (
            "Only moves with saved Stockfish evaluations are included. "
            "Mate scores are converted to centipawn-equivalent scores; "
            "terminal mate rows with unknown winner are excluded. "
            "Games without analysis are excluded."
        ),
    }
