import chess
import chess.pgn
import io
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.core.database import Base
from app.models import EngineEvaluation, Game, Move, Player
from app.services.game_report import generate_game_report


@pytest.mark.parametrize("pgn", [
    '[Event "Test"]\n[Result "*"]\n\n1. e4 a6 2. e5 d5 3. exd6 cxd6 4. Nf3 Nf6 5. d4 g6 6. Nc3 Bg7 7. Be2 O-O 8. O-O *',
    '[Event "Test"]\n[SetUp "1"]\n[FEN "4k3/P7/8/8/8/8/8/4K3 w - - 0 1"]\n[Result "*"]\n\n1. a8=Q+ Kf7 *',
])
def test_report_replays_special_moves_from_the_pgn_start_position(pgn):
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        parsed = chess.pgn.read_game(io.StringIO(pgn))
        assert parsed is not None and not parsed.errors
        game = Game(chesscom_game_id="special-fixture", pgn=pgn, result="*")
        db.add(game)
        db.flush()

        board = parsed.board()
        rows = []
        for ply, move in enumerate(parsed.mainline_moves(), start=1):
            move_number = board.fullmove_number
            san = board.san(move)
            color = "white" if board.turn == chess.WHITE else "black"
            board.push(move)
            rows.append(Move(
                game_id=game.id,
                ply=ply,
                move_number=move_number,
                color=color,
                san=san,
                uci=move.uci(),
                fen=board.fen(),
            ))
        db.add_all(rows)
        db.flush()
        db.add(EngineEvaluation(game_id=game.id, move_id=rows[0].id, score_cp=20))
        db.commit()

        report = generate_game_report(db, game.id)
        assert len(report["moves"]) == len(rows)
        assert report["moves"][-1]["fen_after"] == board.fen()
        assert all(move["fen_after"] == row.fen for move, row in zip(report["moves"], rows))
    engine.dispose()


def test_report_reconstructs_every_ply_and_counts_only_evaluated_moves():
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        white = Player(username="white")
        black = Player(username="black")
        db.add_all([white, black])
        db.flush()
        game = Game(
            chesscom_game_id="report-fixture",
            white_player_id=white.id,
            black_player_id=black.id,
            result="*",
            pgn='[Event "Test"]\n[White "white"]\n[Black "black"]\n[Result "*"]\n\n1. e4 e5 2. Nf3 *',
        )
        db.add(game)
        db.flush()

        board = chess.Board()
        rows = []
        for ply, san in enumerate(("e4", "e5", "Nf3"), start=1):
            move = board.parse_san(san)
            board.push(move)
            rows.append(Move(
                game_id=game.id,
                ply=ply,
                move_number=(ply + 1) // 2,
                color="white" if ply % 2 else "black",
                san=san,
                uci=move.uci(),
                fen=board.fen(),
            ))
        db.add_all(rows)
        db.flush()
        db.add(EngineEvaluation(
            game_id=game.id,
            move_id=rows[0].id,
            score_cp=20,
            score_after_cp=15,
            cp_loss=5,
            move_quality="Best",
        ))
        db.commit()

        report = generate_game_report(db, game.id)

        assert report["summary"]["total_moves"] == 3
        assert report["summary"]["total_moves_analyzed"] == 1
        assert report["summary"]["total_moves_unanalyzed"] == 2
        assert [move["is_analyzed"] for move in report["moves"]] == [True, False, False]
        assert report["moves"][0]["fen_after"] == rows[0].fen
        assert report["moves"][1]["fen_after"] == rows[1].fen
    engine.dispose()
