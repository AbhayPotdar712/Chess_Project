import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.core.database import Base
from app.api.routes.players import normalize_username
from app.api.routes.games import get_player_games
from app.api.routes.training import EvaluateRequest, evaluate_move
from app.models import Game, Move, Player


def test_player_usernames_are_normalized_and_rejected_when_empty():
    assert normalize_username("  MagnusCarlsen  ") == "magnuscarlsen"
    with pytest.raises(HTTPException) as error:
        normalize_username("   ")
    assert error.value.status_code == 400


def test_training_rejects_invalid_positions_before_starting_stockfish():
    payload = EvaluateRequest(
        fen="8/8/8/8/8/8/8/8 w - - 0 1",
        move="e4",
    )
    with pytest.raises(HTTPException) as error:
        evaluate_move(payload)
    assert error.value.status_code == 400


def test_game_history_uses_paginated_joined_player_and_move_data():
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        white = Player(username="white")
        black = Player(username="black")
        db.add_all([white, black])
        db.flush()
        game = Game(
            white_player_id=white.id,
            black_player_id=black.id,
            result="1-0",
        )
        db.add(game)
        db.flush()
        db.add(Move(
            game_id=game.id,
            ply=1,
            move_number=1,
            color="white",
            san="e4",
            uci="e2e4",
            fen="fixture",
        ))
        db.commit()

        result = get_player_games("WHITE", 50, 0, db)

        assert result["total_games"] == 1
        assert result["games"][0]["white"] == "white"
        assert result["games"][0]["black"] == "black"
        assert result["games"][0]["move_count"] == 1

        searched = get_player_games("WHITE", 50, 0, db, "bla")
        assert searched["total_games"] == 1
        assert searched["games"][0]["black"] == "black"
        missing = get_player_games("WHITE", 50, 0, db, "not-a-player")
        assert missing["total_games"] == 0
    engine.dispose()
