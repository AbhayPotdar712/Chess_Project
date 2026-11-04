
import os
import shutil

import chess
import chess.engine
import chess.pgn

from io import StringIO

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.database import settings
from app.models import Game, Move, EngineEvaluation


DEFAULT_STOCKFISH_PATH = "/opt/homebrew/bin/stockfish"
MOVE_QUALITY_THRESHOLDS = {
    "excellent": 25,
    "good": 50,
    "inaccuracy": 100,
    "mistake": 200,
}


def get_stockfish_path() -> str:
    """Find the locally installed Stockfish executable."""

    configured_path = settings.STOCKFISH_PATH

    if configured_path:
        if os.path.isfile(configured_path):
            return configured_path

        raise FileNotFoundError(
            f"Stockfish executable not found: {configured_path}"
        )

    discovered_path = shutil.which("stockfish")

    if discovered_path:
        return discovered_path

    if os.path.isfile(DEFAULT_STOCKFISH_PATH):
        return DEFAULT_STOCKFISH_PATH

    raise FileNotFoundError(
        "Stockfish was not found. Check your installation."
    )


def evaluate_position(engine, board, depth) -> tuple[int | None, int | None, str | None]:
    """
    Evaluate a position from White's perspective.

    Returns centipawn score, mate score and best move.
    """

    if board.is_game_over():
        outcome = board.outcome()

        if outcome is None or outcome.winner is None:
            return 0, None, None

        return None, 0, None

    info = engine.analyse(
        board,
        chess.engine.Limit(depth=depth)
    )

    white_score = info["score"].white()

    score_cp = white_score.score()
    mate_in = white_score.mate()

    principal_variation = info.get("pv", [])

    best_move = (
        principal_variation[0].uci()
        if principal_variation
        else None
    )

    return score_cp, mate_in, best_move


def calculate_cp_loss(
    score_before: int,
    score_after: int,
    moving_color: chess.Color
) -> int:
    """Calculate centipawn loss from the moving player's perspective."""

    if moving_color == chess.WHITE:
        loss = score_before - score_after
    else:
        loss = score_after - score_before

    return max(0, loss)


def classify_move(cp_loss: int | None, is_best_move: bool) -> str:
    """
    Initial move-quality classification.

    Thresholds are provisional and will be calibrated later.
    """

    if is_best_move:
        return "Best"

    if cp_loss is None:
        return "Mate score change"

    if cp_loss <= MOVE_QUALITY_THRESHOLDS["excellent"]:
        return "Excellent"

    if cp_loss <= MOVE_QUALITY_THRESHOLDS["good"]:
        return "Good"

    if cp_loss <= MOVE_QUALITY_THRESHOLDS["inaccuracy"]:
        return "Inaccuracy"

    if cp_loss <= MOVE_QUALITY_THRESHOLDS["mistake"]:
        return "Mistake"

    return "Blunder"


def analyze_game(
    db: Session,
    game_id: int,
    depth: int = 12,
) -> dict:
    """
    Analyse every move in a stored game.

    Stores:
    - Position evaluation before the move.
    - Position evaluation after the move.
    - Best engine move.
    - Centipawn loss.
    - Move quality.
    """

    if depth < 8 or depth > 18:
        raise ValueError(
            "Analysis depth must be between 8 and 18."
        )

    game = db.get(Game, game_id)

    if game is None:
        raise ValueError("Game not found.")

    if not game.pgn:
        raise ValueError("Game does not contain PGN data.")

    parsed_game = chess.pgn.read_game(
        StringIO(game.pgn)
    )

    if parsed_game is None or parsed_game.errors:
        raise ValueError("Unable to parse the stored PGN.")

    stored_moves = db.scalars(
        select(Move)
        .where(Move.game_id == game_id)
        .order_by(Move.ply)
    ).all()

    pgn_moves = list(parsed_game.mainline_moves())

    if len(stored_moves) != len(pgn_moves):
        raise ValueError(
            "Stored move count does not match the PGN."
        )

    engine = None
    evaluations = []
    results = []

    try:
        engine = chess.engine.SimpleEngine.popen_uci(
            get_stockfish_path(),
            timeout=120.0
        )

        engine.configure({
            "Threads": 2,
            "Hash": 128,
        })

        engine_name = engine.id.get("name", "Stockfish")
        engine_version = engine_name

        board = parsed_game.board()

        for stored_move, played_move in zip(
            stored_moves,
            pgn_moves
        ):

            if played_move not in board.legal_moves:
                raise ValueError(
                    f"Illegal move at ply {stored_move.ply}."
                )

            moving_color = board.turn

            # Evaluate the position before the played move.
            score_before, mate_before, best_move = (
                evaluate_position(engine, board, depth)
            )

            played_uci = played_move.uci()

            # Apply the actual played move.
            board.push(played_move)

            # Evaluate the resulting position.
            score_after, mate_after, _ = (
                evaluate_position(engine, board, depth)
            )

            # Calculate loss for the player who made the move.
            cp_loss = (
                calculate_cp_loss(score_before, score_after, moving_color)
                if (
                    mate_before is None
                    and mate_after is None
                    and score_before is not None
                    and score_after is not None
                )
                else None
            )

            is_best_move = played_uci == best_move

            quality = classify_move(
                cp_loss,
                is_best_move
            )

            evaluation = EngineEvaluation(
                game_id=game_id,
                move_id=stored_move.id,
                engine_name=engine_name,
                engine_version=engine_version,
                depth=depth,
                score_cp=score_before,
                score_after_cp=score_after,
                mate_in=mate_before,
                mate_after_in=mate_after,
                best_move=best_move,
                cp_loss=cp_loss,
                move_quality=quality,
            )

            evaluations.append(evaluation)

            results.append({
                "move_id": stored_move.id,
                "ply": stored_move.ply,
                "move_number": stored_move.move_number,
                "color": stored_move.color,
                "played_move": stored_move.san,
                "played_uci": played_uci,
                "best_move": best_move,
                "score_before_cp": score_before,
                "score_after_cp": score_after,
                "mate_before": mate_before,
                "mate_after": mate_after,
                "cp_loss": cp_loss,
                "move_quality": quality,
            })

        db.execute(
            delete(EngineEvaluation).where(
                EngineEvaluation.game_id == game_id
            )
        )

        db.add_all(evaluations)
        db.flush()

        db.commit()

        return {
            "game_id": game_id,
            "engine": engine_name,
            "engine_version": engine_version,
            "depth": depth,
            "score_perspective": "white",
            "total_moves_analyzed": len(results),
            "white": {
                "moves": sum(
                    1 for r in results if r["color"] == "white"
                )
            },
            "black": {
                "moves": sum(
                    1 for r in results if r["color"] == "black"
                )
            },
            "evaluations": results,
        }

    except Exception:
        db.rollback()
        raise

    finally:
        if engine is not None:
            try:
                engine.quit()
            except (chess.engine.EngineError, TimeoutError):
                pass
