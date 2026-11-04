
import chess
import chess.pgn

import logging
from datetime import datetime, timezone
from io import StringIO

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Game, Move, Player
from app.services.opening_classifier import classify_opening, get_or_create_opening


logger = logging.getLogger(__name__)


def get_or_create_player(db: Session, username: str) -> Player:
    """Find a player or create a new player record."""

    username = username.strip().lower()

    player = db.scalar(
        select(Player).where(Player.username == username)
    )

    if player is None:
        player = Player(username=username)
        db.add(player)
        db.flush()

    return player


def get_played_at(game_data: dict, headers) -> datetime:
    """Determine the game's UTC date and time."""

    end_time = game_data.get("end_time")

    if end_time:
        return datetime.fromtimestamp(
            int(end_time),
            tz=timezone.utc
        )

    date_value = headers.get("UTCDate") or headers.get("Date")
    time_value = headers.get("UTCTime") or headers.get("Time", "00:00:00")

    if date_value and date_value != "????.??.??":
        try:
            return datetime.strptime(
                f"{date_value} {time_value}",
                "%Y.%m.%d %H:%M:%S"
            ).replace(tzinfo=timezone.utc)
        except ValueError:
            pass

    return datetime.now(timezone.utc)


def import_single_game(
    db: Session,
    game_data: dict
) -> dict:
    """
    Parse one Chess.com game and save its metadata and moves.

    Returns an import status for the game.
    """

    pgn_text = game_data.get("pgn")

    if not pgn_text:
        return {
            "status": "failed",
            "reason": "PGN data is missing."
        }

    game_key = (
        game_data.get("uuid")
        or game_data.get("url")
    )

    if not game_key:
        return {
            "status": "failed",
            "reason": "Game has no unique Chess.com identifier."
        }

    game_key = str(game_key)

    existing_game = db.scalar(
        select(Game).where(
            Game.chesscom_game_id == game_key
        )
    )

    if existing_game is not None:
        return {
            "status": "skipped",
            "game_id": existing_game.id,
            "reason": "Game already imported."
        }

    parsed_game = chess.pgn.read_game(
        StringIO(pgn_text)
    )

    if parsed_game is None:
        return {
            "status": "failed",
            "reason": "Unable to parse PGN."
        }

    headers = parsed_game.headers

    white_username = headers.get("White", "").strip()
    black_username = headers.get("Black", "").strip()

    if not white_username or not black_username:
        return {
            "status": "failed",
            "reason": "White or Black player is missing from PGN."
        }

    if parsed_game.errors:
        return {
            "status": "failed",
            "reason": "PGN contains parsing errors."
        }

    white_player = get_or_create_player(
        db, white_username
    )

    black_player = get_or_create_player(
        db, black_username
    )

    new_game = Game(
        chesscom_game_id=game_key,
        white_player_id=white_player.id,
        black_player_id=black_player.id,
        played_at=get_played_at(game_data, headers),
        time_control=game_data.get("time_control")
        or headers.get("TimeControl"),
        result=headers.get("Result", "*"),
        termination=headers.get("Termination"),
        pgn=pgn_text,
        source="chesscom_import",
    )

    db.add(new_game)
    db.flush()

    board = parsed_game.board()
    move_records = []

    for ply, move in enumerate(parsed_game.mainline_moves(), start=1):
        move_number = board.fullmove_number
        color = "white" if board.turn == chess.WHITE else "black"

        san = board.san(move)
        uci = move.uci()

        board.push(move)

        move_records.append(
            Move(
                game_id=new_game.id,
                ply=ply,
                move_number=move_number,
                color=color,
                san=san,
                uci=uci,
                fen=board.fen(),
            )
        )

    if move_records:
        db.add_all(move_records)

    opening_data = classify_opening(pgn_text)
    if opening_data is not None:
        eco, opening_name = opening_data
        new_game.opening = get_or_create_opening(db, eco, opening_name)

    db.flush()

    return {
        "status": "imported",
        "game_id": new_game.id,
        "chesscom_game_id": game_key,
        "move_count": len(move_records),
        "opening": opening_name if opening_data else None,
        "white": white_username,
        "black": black_username,
        "result": new_game.result,
    }


def import_monthly_games(
    db: Session,
    games: list
) -> dict:
    """Import a collection of Chess.com games safely."""

    imported = 0
    skipped = 0
    failed = 0

    details = []

    for game_data in games:
        try:
            result = import_single_game(db, game_data)

            if result["status"] == "imported":
                db.commit()
                imported += 1

            elif result["status"] == "skipped":
                skipped += 1

            else:
                db.rollback()
                failed += 1

            details.append(result)

        except Exception as error:
            db.rollback()
            failed += 1
            game_identifier = game_data.get("uuid") or game_data.get("url") or "unknown"
            logger.error(
                "Chess.com import failed for game %s (%s)",
                game_identifier,
                type(error).__name__,
            )

            details.append({
                "status": "failed",
                "reason": "Game could not be saved due to an internal import error.",
            })

    return {
        "total_games_received": len(games),
        "imported": imported,
        "skipped": skipped,
        "failed": failed,
        "details": details,
    }
