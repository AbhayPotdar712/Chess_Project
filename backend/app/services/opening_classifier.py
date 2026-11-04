"""Conservative opening classification using the CC0 Lichess ECO data."""

import csv
import io
import re
from functools import lru_cache
from pathlib import Path
from urllib.parse import unquote, urlparse

import chess
import chess.pgn
from sqlalchemy import and_, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import Game, Opening


DATA_DIR = Path(__file__).resolve().parents[3] / "data" / "reference" / "eco"


def _position_key(board: chess.Board) -> tuple[str, bool, str, str]:
    """Position identity includes side to move, castling, and legal en-passant."""
    return (
        board.board_fen(),
        board.turn,
        board.castling_xfen(),
        board.epd().split(" ")[3] if board.has_legal_en_passant() else "-",
    )


@lru_cache(maxsize=1)
def _opening_positions() -> dict[tuple[str, bool, str, str], tuple[int, str, str]]:
    """Map known positions to their deepest known ECO line and opening name."""
    positions: dict[tuple[str, bool, str, str], tuple[int, str, str]] = {}
    for path in sorted(DATA_DIR.glob("[abcde].tsv")):
        with path.open(encoding="utf-8", newline="") as source:
            for row in csv.DictReader(source, delimiter="\t"):
                game = chess.pgn.read_game(io.StringIO(row.get("pgn", "")))
                if game is None or game.errors:
                    continue
                board = game.board()
                for ply, move in enumerate(game.mainline_moves(), start=1):
                    if move not in board.legal_moves:
                        break
                    board.push(move)
                    candidate = (ply, row["eco"], row["name"])
                    key = _position_key(board)
                    if candidate > positions.get(key, (0, "", "")):
                        positions[key] = candidate
    return positions


def _usable_header(headers) -> tuple[str, str] | None:
    eco = headers.get("ECO", "").strip().upper()
    name = headers.get("Opening", "").strip()
    url = headers.get("ECOUrl", "").strip().lower()
    placeholders = {"", "?", "unknown", "unclassified", "undefined"}
    if name.lower() in placeholders or "undefined" in url:
        name = ""
    if not name and url and "undefined" not in url:
        slug = unquote(urlparse(url).path.rstrip("/").split("/")[-1])
        if slug.lower() not in placeholders:
            name = re.sub(r"[-_]+", " ", slug).strip()
            name = re.sub(r"\b(Queens|Kings)\b", lambda match: "Queen's" if match.group(1) == "Queens" else "King's", name)
    if not name:
        return None
    if eco and (len(eco) != 3 or eco[0] not in "ABCDE" or not eco[1:].isdigit()):
        eco = ""
    return eco or "UNK", name


def classify_opening(pgn_text: str) -> tuple[str, str] | None:
    """Prefer meaningful PGN metadata, then match the deepest known position."""
    game = chess.pgn.read_game(io.StringIO(pgn_text or ""))
    if game is None or game.errors:
        return None
    header = _usable_header(game.headers)
    if header:
        return header

    board = game.board()
    best: tuple[int, int, str, str] | None = None
    for ply, move in enumerate(game.mainline_moves(), start=1):
        if move not in board.legal_moves:
            return None
        board.push(move)
        candidate = _opening_positions().get(_position_key(board))
        if candidate and (best is None or (ply, candidate[0]) > (best[0], best[1])):
            best = (ply, candidate[0], candidate[1], candidate[2])
    return (best[2], best[3]) if best else None


def get_or_create_opening(db: Session, eco: str, full_name: str) -> Opening:
    """Reuse an existing opening record or create it once."""
    if ":" in full_name:
        name, variation = full_name.split(":", 1)
        name, variation = name.strip(), variation.strip() or None
    else:
        name, variation = full_name.strip(), None
    opening = db.scalar(
        select(Opening).where(
            Opening.eco == eco,
            or_(
                Opening.name == full_name,
                and_(
                    Opening.name == name,
                    Opening.variation.is_(None) if variation is None else Opening.variation == variation,
                ),
            ),
        )
    )
    if opening is None:
        opening = Opening(eco=eco, name=name, variation=variation)
        try:
            with db.begin_nested():
                db.add(opening)
                db.flush()
        except IntegrityError:
            opening = db.scalar(
                select(Opening).where(
                    Opening.eco == eco,
                    or_(
                        Opening.name == full_name,
                        and_(
                            Opening.name == name,
                            Opening.variation.is_(None) if variation is None else Opening.variation == variation,
                        ),
                    ),
                )
            )
            if opening is None:
                raise
    return opening


def classify_unlinked_games(db: Session) -> dict[str, int]:
    """Link existing games that can be classified; caller owns the transaction."""
    games = db.scalars(
        select(Game).where(Game.opening_id.is_(None)).order_by(Game.id)
    ).all()
    classified = empty = unmatched = 0
    for game in games:
        if not game.pgn:
            empty += 1
            continue
        result = classify_opening(game.pgn)
        if result is None:
            unmatched += 1
            continue
        game.opening = get_or_create_opening(db, *result)
        classified += 1
    return {
        "examined": len(games),
        "classified": classified,
        "empty_pgn": empty,
        "unmatched": unmatched,
    }
