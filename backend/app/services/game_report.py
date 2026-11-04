
import math
import io

import chess
import chess.pgn

from sqlalchemy import text
from sqlalchemy.orm import Session

from app.models import Game, Player


def calculate_accuracy(cp_losses: list[int]) -> float | None:
    """
    Calculate a custom accuracy score from centipawn losses.

    Formula:
        accuracy = average(100 * exp(-CPL / 150))

    This is an internal project metric, not the official
    Chess.com accuracy formula.
    """

    if not cp_losses:
        return None

    move_scores = [
        100 * math.exp(-max(0, loss) / 150)
        for loss in cp_losses
    ]

    return round(sum(move_scores) / len(move_scores), 2)


def generate_game_report(db: Session, game_id: int) -> dict:
    """Generate a performance report for a stored chess game."""

    game = db.get(Game, game_id)

    if game is None:
        raise ValueError("Game not found.")

    query = text("""
        SELECT
            m.ply,
            m.move_number,
            m.color,
            m.san,
            m.fen AS stored_fen,
            e.id AS evaluation_id,
            e.engine_name,
            e.engine_version,
            e.depth,
            e.evaluated_at,
            e.best_move,
            e.score_cp,
            e.score_after_cp,
            e.mate_in,
            e.mate_after_in,
            e.cp_loss,
            e.move_quality
        FROM moves AS m
        LEFT JOIN engine_evaluations AS e
            ON e.id = (
                SELECT e2.id
                FROM engine_evaluations AS e2
                WHERE e2.move_id = m.id
                ORDER BY e2.evaluated_at DESC, e2.id DESC
                LIMIT 1
            )
        WHERE m.game_id = :game_id
        ORDER BY m.ply
    """)

    rows = db.execute(
        query,
        {"game_id": game_id}
    ).mappings().all()

    if not rows:
        raise ValueError("Game contains no stored moves.")

    if not any(row["evaluation_id"] is not None for row in rows):
        raise ValueError(
            "No Stockfish evaluations found. Analyse this game first."
        )

    if not game.pgn:
        raise ValueError("Game does not contain PGN data.")
    parsed_game = chess.pgn.read_game(io.StringIO(game.pgn))
    if parsed_game is None or parsed_game.errors:
        raise ValueError("Unable to parse the stored PGN for replay.")
    pgn_moves = list(parsed_game.mainline_moves())
    if len(rows) != len(pgn_moves):
        raise ValueError("Stored move count does not match the PGN.")

    white_losses: list[int] = []
    black_losses: list[int] = []

    quality_counts = {
        "Best": 0,
        "Excellent": 0,
        "Good": 0,
        "Inaccuracy": 0,
        "Mistake": 0,
        "Blunder": 0,
        "Mate score change": 0,
    }

    move_details = []
    analysis_depths: set[int] = set()
    board = parsed_game.board()

    for row, pgn_move in zip(rows, pgn_moves):
        color = (row["color"] or "").strip().lower()
        has_evaluation = row["evaluation_id"] is not None

        fen_before = board.fen()
        fen_after = None

        try:
            parsed_move = board.parse_san(row["san"])
            if parsed_move != pgn_move:
                raise ValueError("Stored move sequence does not match the PGN.")
            board.push(parsed_move)
            fen_after = board.fen()
        except (ValueError, chess.InvalidMoveError, chess.IllegalMoveError):
            raise ValueError(
                f"Unable to reconstruct game position at ply {row['ply']} "
                f"({row['san']}). Check the stored PGN moves."
            )
        if row["stored_fen"] and row["stored_fen"] != fen_after:
            raise ValueError(
                f"Stored FEN does not match replay at ply {row['ply']}."
            )

        cp_loss = (
            max(0, int(row["cp_loss"]))
            if has_evaluation and row["cp_loss"] is not None
            else None
        )
        quality = (
            row["move_quality"] or "Unclassified"
            if has_evaluation else "Not analyzed"
        )

        if has_evaluation:
            if color == "white":
                if cp_loss is not None:
                    white_losses.append(cp_loss)
            elif color == "black":
                if cp_loss is not None:
                    black_losses.append(cp_loss)

            if quality in quality_counts:
                quality_counts[quality] += 1

        move_details.append({
            "ply": row["ply"],
            "move_number": row["move_number"],
            "color": color,
            "played_move": row["san"],
            "best_move": row["best_move"],
            "engine_name": row["engine_name"],
            "engine_version": row["engine_version"],
            "depth": row["depth"],
            "evaluated_at": (
                row["evaluated_at"].isoformat()
                if hasattr(row["evaluated_at"], "isoformat")
                else str(row["evaluated_at"]) if row["evaluated_at"] else None
            ),
            "score_before_cp": row["score_cp"],
            "score_after_cp": row["score_after_cp"],
            "mate_before": row["mate_in"],
            "mate_after": row["mate_after_in"],
            "cp_loss": cp_loss,
            "move_quality": quality,
            "fen_before": fen_before,
            "fen_after": fen_after,
            "is_analyzed": has_evaluation,
        })
        if has_evaluation and row["depth"] is not None:
            analysis_depths.add(int(row["depth"]))

    all_losses = white_losses + black_losses

    average_cpl = (
        round(sum(all_losses) / len(all_losses), 2)
        if all_losses else None
    )

    white_average_cpl = (
        round(sum(white_losses) / len(white_losses), 2)
        if white_losses else None
    )

    black_average_cpl = (
        round(sum(black_losses) / len(black_losses), 2)
        if black_losses else None
    )

    white_player = db.get(Player, game.white_player_id) if game.white_player_id else None
    black_player = db.get(Player, game.black_player_id) if game.black_player_id else None

    return {
        "game_id": game_id,
        "white_username": white_player.username if white_player else None,
        "black_username": black_player.username if black_player else None,
        "opening": (
            f"{game.opening.name}: {game.opening.variation}"
            if game.opening and game.opening.variation
            else game.opening.name if game.opening else None
        ),
        "score_perspective": "white",
        "analysis_depths": sorted(analysis_depths),
        "result": game.result,
        "time_control": game.time_control,
        "played_at": (
            game.played_at.isoformat()
            if game.played_at else None
        ),
        "summary": {
            "total_moves": len(move_details),
            "total_moves_analyzed": sum(
                1 for move in move_details if move["is_analyzed"]
            ),
            "total_moves_unanalyzed": sum(
                1 for move in move_details if not move["is_analyzed"]
            ),
            "average_centipawn_loss": average_cpl,
            "cpl_sample_size": len(all_losses),
            "accuracy_metric": "Custom exponential CPL metric",
            "overall_accuracy": calculate_accuracy(all_losses),
        },
        "white": {
            "moves_analyzed": sum(
                1 for move in move_details
                if move["is_analyzed"] and move["color"] == "white"
            ),
            "cpl_sample_size": len(white_losses),
            "accuracy": calculate_accuracy(white_losses),
            "average_centipawn_loss": white_average_cpl,
        },
        "black": {
            "moves_analyzed": sum(
                1 for move in move_details
                if move["is_analyzed"] and move["color"] == "black"
            ),
            "cpl_sample_size": len(black_losses),
            "accuracy": calculate_accuracy(black_losses),
            "average_centipawn_loss": black_average_cpl,
        },
        "move_quality_counts": quality_counts,
        "moves": move_details,
    }
