import chess
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.core.database import Base
from app.models import Game, Move, Opening, Player
from app.services.opening_analytics import get_opening_analytics


def test_analytics_reads_opening_links_and_uses_persisted_move_counts():
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        white = Player(username="white")
        black = Player(username="black")
        opening = Opening(eco="B90", name="Sicilian Defense", variation="Najdorf")
        db.add_all([white, black, opening])
        db.flush()
        pgn = '[Event "Test"]\n[White "white"]\n[Black "black"]\n[Result "1-0"]\n\n1. e4 c5 2. Nf3 d6 1-0'
        game = Game(
            white_player_id=white.id,
            black_player_id=black.id,
            opening_id=opening.id,
            result="1-0",
            pgn=pgn,
        )
        db.add(game)
        db.flush()
        board = chess.Board()
        for ply, move in enumerate(("e4", "c5", "Nf3", "d6"), start=1):
            move_obj = board.parse_san(move)
            move_number = board.fullmove_number
            color = "white" if board.turn == chess.WHITE else "black"
            board.push(move_obj)
            db.add(Move(
                game_id=game.id,
                ply=ply,
                move_number=move_number,
                color=color,
                san=move,
                uci=move_obj.uci(),
                fen=board.fen(),
            ))
        db.commit()

        result = get_opening_analytics(db, "WHITE")

        assert result["classified_games"] == 1
        assert result["unclassified_games"] == 0
        assert result["openings"][0]["name"] == "Sicilian Defense: Najdorf"
        assert result["openings"][0]["average_plies"] == 4
        assert result["overall_win_rate"] == 100.0
    engine.dispose()
