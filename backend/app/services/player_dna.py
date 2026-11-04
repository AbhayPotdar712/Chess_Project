import io
import math
import statistics

import chess
import chess.pgn
from sqlalchemy import text
from sqlalchemy.orm import Session


def _score_from_centipawn_loss(losses: list[float]) -> float | None:
    if not losses:
        return None

    scores = [100 * math.exp(-max(0, loss) / 150) for loss in losses]
    return round(sum(scores) / len(scores), 2)


def _consistency_score(losses: list[float]) -> float | None:
    if len(losses) < 2:
        return None

    variation = statistics.pstdev(losses)
    return round(100 * math.exp(-variation / 150), 2)


def get_player_dna(db: Session, username: str) -> dict:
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

    games = db.execute(
        text("""
            SELECT id, pgn, white_player_id, black_player_id
            FROM games
            WHERE white_player_id = :player_id
               OR black_player_id = :player_id
            ORDER BY played_at
        """),
        {"player_id": player["id"]},
    ).mappings().all()

    if not games:
        raise ValueError("No games found for this player.")

    # Collect the player's Stockfish centipawn-loss values.
    evaluation_rows = db.execute(
        text("""
            SELECT g.id AS game_id, e.cp_loss
            FROM games g
            JOIN moves m ON m.game_id = g.id
            JOIN engine_evaluations e ON e.move_id = m.id
            WHERE (
                (g.white_player_id = :player_id AND LOWER(m.color) = 'white')
                OR
                (g.black_player_id = :player_id AND LOWER(m.color) = 'black')
            )
            AND e.cp_loss IS NOT NULL
        """),
        {"player_id": player["id"]},
    ).mappings().all()

    all_losses = [
        max(0.0, float(row["cp_loss"]))
        for row in evaluation_rows
        if row["cp_loss"] is not None
    ]

    captures = 0
    checks = 0
    user_moves = 0
    endgame_games = 0
    opening_signatures = set()
    parsed_games = 0

    for game_row in games:
        pgn_text = game_row["pgn"]

        if not pgn_text:
            continue

        try:
            game = chess.pgn.read_game(io.StringIO(pgn_text))
        except Exception:
            continue

        if game is None:
            continue

        is_white = game_row["white_player_id"] == player["id"]
        board = game.board()
        user_opening_moves = []
        game_user_moves = 0

        for move in game.mainline_moves():
            is_user_turn = board.turn == chess.WHITE if is_white else board.turn == chess.BLACK

            if is_user_turn:
                game_user_moves += 1
                user_moves += 1

                if board.is_capture(move):
                    captures += 1

                board.push(move)

                if board.is_check():
                    checks += 1

                if len(user_opening_moves) < 5:
                    user_opening_moves.append(board.peek().uci())

            else:
                board.push(move)

        if game_user_moves:
            parsed_games += 1
            opening_signatures.add(tuple(user_opening_moves))

        if board.fullmove_number >= 31:
            endgame_games += 1

    tactical_moves = captures + checks
    tactical_activity = (
        round(min(100, tactical_moves / user_moves * 100), 2)
        if user_moves else None
    )

    opening_variety = (
        round(len(opening_signatures) / parsed_games * 100, 2)
        if parsed_games else None
    )

    endgame_tendency = (
        round(endgame_games / parsed_games * 100, 2)
        if parsed_games else None
    )

    positional_discipline = _score_from_centipawn_loss(all_losses)
    consistency = _consistency_score(all_losses)

    metrics = [
        {
            "key": "tactical_activity",
            "label": "Tactical Activity",
            "value": tactical_activity,
            "description": "Percentage of your moves that capture or give check.",
            "sample_size": user_moves,
        },
        {
            "key": "opening_variety",
            "label": "Opening Variety",
            "value": opening_variety,
            "description": "Unique first-five-move sequences as a percentage of parsed games.",
            "sample_size": parsed_games,
        },
        {
            "key": "endgame_tendency",
            "label": "Endgame Tendency",
            "value": endgame_tendency,
            "description": "Percentage of parsed games reaching at least 60 plies.",
            "sample_size": parsed_games,
        },
        {
            "key": "positional_discipline",
            "label": "Positional Discipline",
            "value": positional_discipline,
            "description": "Custom move-accuracy score derived from Stockfish centipawn loss.",
            "sample_size": len(all_losses),
        },
        {
            "key": "consistency",
            "label": "Consistency",
            "value": consistency,
            "description": "A higher score means less variation in your analyzed centipawn loss.",
            "sample_size": len(all_losses),
        },
    ]

    return {
        "username": player["username"],
        "total_games": len(games),
        "parsed_games": parsed_games,
        "total_moves": user_moves,
        "analyzed_moves": len(all_losses),
        "captures": captures,
        "checks": checks,
        "endgame_games": endgame_games,
        "unique_opening_sequences": len(opening_signatures),
        "metrics": metrics,
        "data_note": (
            "These are project-defined indicators, not official Chess.com ratings "
            "or psychological assessments. Tactical Activity counts captures and "
            "checks separately, so a move that does both contributes twice. "
            "Stockfish-based indicators use only moves with saved evaluations."
        ),
    }
