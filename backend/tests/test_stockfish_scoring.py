import chess

from app.services.stockfish import calculate_cp_loss, classify_move


def test_cp_loss_uses_the_moving_players_perspective():
    assert calculate_cp_loss(100, 250, chess.WHITE) == 0
    assert calculate_cp_loss(100, 250, chess.BLACK) == 150
    assert calculate_cp_loss(100, 25, chess.WHITE) == 75


def test_mate_score_changes_are_not_fabricated_as_centipawn_loss():
    assert classify_move(None, False) == "Mate score change"


def test_move_quality_boundaries_are_stable():
    assert classify_move(25, False) == "Excellent"
    assert classify_move(26, False) == "Good"
    assert classify_move(51, False) == "Inaccuracy"
    assert classify_move(101, False) == "Mistake"
    assert classify_move(201, False) == "Blunder"
