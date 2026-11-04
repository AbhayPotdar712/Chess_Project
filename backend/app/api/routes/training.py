
import os
import shutil

import chess
import chess.engine
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.core.database import settings

router = APIRouter(prefix="/api/training", tags=["Training Arena"])


class EvaluateRequest(BaseModel):
    fen: str = Field(min_length=1, max_length=100)
    move: str = Field(min_length=1, max_length=20)
    depth: int = Field(default=12, ge=1, le=20)


def engine_path():
    configured = settings.STOCKFISH_PATH
    if configured:
        if os.path.isfile(configured):
            return configured
        raise FileNotFoundError(f"Stockfish executable not found: {configured}")

    discovered = shutil.which("stockfish")
    fallback = "/opt/homebrew/bin/stockfish"
    if discovered:
        return discovered
    if os.path.isfile(fallback):
        return fallback
    raise FileNotFoundError("Stockfish executable not found. Configure STOCKFISH_PATH.")


@router.post("/evaluate")
def evaluate_move(payload: EvaluateRequest):
    try:
        board = chess.Board(payload.fen)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=f"Invalid FEN: {exc}")

    if not board.is_valid():
        raise HTTPException(status_code=400, detail="The FEN describes an invalid chess position.")

    if board.is_game_over():
        raise HTTPException(status_code=400, detail="The position is already over.")

    mover = board.turn

    try:
        try:
            move = board.parse_uci(payload.move.strip())
        except ValueError:
            try:
                move = board.parse_san(payload.move.strip())
            except ValueError:
                raise HTTPException(
                    status_code=400,
                    detail="Invalid or illegal move. Enter SAN or UCI notation."
                )

        if move not in board.legal_moves:
            raise HTTPException(status_code=400, detail="Illegal move.")

        path = engine_path()
        if not os.path.isfile(path):
            raise HTTPException(
                status_code=503,
                detail="Stockfish executable not found. Configure STOCKFISH_PATH."
            )

        with chess.engine.SimpleEngine.popen_uci(path, timeout=120.0) as engine:
            before = engine.analyse(
                board,
                chess.engine.Limit(depth=payload.depth)
            )
            principal_variation = before.get("pv", [])
            if not principal_variation:
                raise HTTPException(status_code=503, detail="Stockfish did not return a best move.")
            best_move = principal_variation[0]
            best_score = before["score"].pov(mover)
            played_san = board.san(move)

            board.push(move)

            if board.is_checkmate():
                played_score = chess.engine.PovScore(chess.engine.Mate(0), mover)
            elif board.is_game_over():
                played_score = chess.engine.PovScore(chess.engine.Cp(0), mover)
            else:
                after = engine.analyse(
                    board,
                    chess.engine.Limit(depth=payload.depth)
                )
                played_score = after["score"].pov(mover)

        best_cp = best_score.score()
        played_cp = played_score.score()
        centipawn_loss = (
            max(0, int(best_cp - played_cp))
            if best_score.mate() is None and played_score.mate() is None
            and best_cp is not None and played_cp is not None
            else None
        )

        if move == best_move:
            quality = "Best"
        elif centipawn_loss is None:
            quality = "Mate score change"
        elif centipawn_loss <= 20:
            quality = "Excellent"
        elif centipawn_loss <= 50:
            quality = "Good"
        elif centipawn_loss <= 100:
            quality = "Inaccuracy"
        elif centipawn_loss <= 200:
            quality = "Mistake"
        else:
            quality = "Blunder"

        return {
            "played_move": payload.move,
            "played_san": played_san,
            "best_move_uci": best_move.uci(),
            "best_move_san": chess.Board(payload.fen).san(best_move),
            "centipawn_loss": centipawn_loss,
            "best_mate": best_score.mate(),
            "played_mate": played_score.mate(),
            "quality": quality,
            "depth": payload.depth,
            "fen_after": board.fen(),
            "is_check": board.is_check(),
            "is_checkmate": board.is_checkmate(),
            "game_over": board.is_game_over(),
        }

    except HTTPException:
        raise
    except FileNotFoundError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    except TimeoutError:
        raise HTTPException(status_code=504, detail="Stockfish evaluation timed out. Try a lower depth.")
    except chess.engine.EngineError as exc:
        raise HTTPException(status_code=503, detail=f"Stockfish error: {exc}")
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))
