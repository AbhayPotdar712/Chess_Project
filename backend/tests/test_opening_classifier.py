from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.core.database import Base
from app.models import Game, Opening, Player
from app.services.opening_classifier import classify_opening
from app.services.pgn_importer import import_single_game


def test_classifier_matches_a_known_move_sequence():
    pgn = """[Event "Test"]
[White "White"]
[Black "Black"]
[Result "*"]

1. e4 c5 2. Nf3 d6 3. d4 cxd4 *
"""

    eco, name = classify_opening(pgn)

    assert eco.startswith("B")
    assert "Sicilian" in name


def test_classifier_leaves_empty_games_unclassified():
    assert classify_opening('[Event "Empty"]\n[Result "*"]\n\n*') is None


def test_importer_links_classified_game_to_reused_opening():
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        db.add_all([Player(username="white"), Player(username="black")])
        db.flush()
        game_data = {
            "uuid": "fixture-1",
            "pgn": """[Event "Test"]
[White "white"]
[Black "black"]
[Result "*"]

1. e4 c5 2. Nf3 d6 3. d4 cxd4 *
""",
        }
        first = import_single_game(db, game_data)
        db.commit()
        count_after_first = len(db.scalars(select(Opening)).all())

        assert first["status"] == "imported"
        imported_game = db.get(Game, first["game_id"])
        assert imported_game is not None and imported_game.opening is not None

        second = import_single_game(db, {**game_data, "uuid": "fixture-2"})
        db.commit()

        assert second["status"] == "imported"
        assert len(db.scalars(select(Opening)).all()) == count_after_first
    engine.dispose()
