import chess
from fastapi import APIRouter
from pydantic import BaseModel, Field

router = APIRouter(prefix="/api/tactics", tags=["Tactical Pattern Recognition"])

PIECE_VALUES = {
    chess.PAWN: 1,
    chess.KNIGHT: 3,
    chess.BISHOP: 3,
    chess.ROOK: 5,
    chess.QUEEN: 9,
    chess.KING: 100,
}


class PositionInput(BaseModel):
    game_id: int = Field(gt=0)
    move_number: int = Field(gt=0)
    fen_before: str = Field(min_length=1, max_length=100)
    played_move: str = Field(min_length=1, max_length=20)
    best_move: str | None = Field(default=None, max_length=20)


class TacticalRequest(BaseModel):
    positions: list[PositionInput] = Field(default_factory=list, max_length=100)


def parse_move(board: chess.Board, move_text: str):
    try:
        move = board.parse_san(move_text)
        if move in board.legal_moves:
            return move
    except (ValueError, TypeError):
        pass

    try:
        move = chess.Move.from_uci(move_text)
        if move in board.legal_moves:
            return move
    except (ValueError, TypeError):
        pass

    return None


def classify_position(item: PositionInput):
    try:
        board = chess.Board(item.fen_before)
    except ValueError:
        return {"game_id": item.game_id, "move_number": item.move_number,
                "patterns": [], "error": "Invalid FEN"}

    if not board.is_valid():
        return {"game_id": item.game_id, "move_number": item.move_number,
                "patterns": [], "error": "Invalid chess position"}

    move = parse_move(board, item.played_move)
    if move is None:
        return {"game_id": item.game_id, "move_number": item.move_number,
                "patterns": [], "error": "Move could not be parsed"}

    moving_color = board.turn
    moved_piece = board.piece_at(move.from_square)
    board.push(move)

    patterns = []
    moved_square = move.to_square
    enemy = not moving_color

    # 1. Fork: the moved piece attacks multiple valuable enemy pieces.
    attacked_squares = board.attacks(moved_square)
    targets = []

    for square in attacked_squares:
        piece = board.piece_at(square)
        if piece and piece.color == enemy and piece.piece_type != chess.PAWN:
            targets.append({
                "square": chess.square_name(square),
                "piece": chess.piece_name(piece.piece_type),
                "value": PIECE_VALUES[piece.piece_type],
            })

    valuable_targets = [target for target in targets if target["value"] >= 3]

    if len(valuable_targets) >= 2:
        patterns.append({
            "type": "Fork",
            "description": "The moved piece attacks multiple valuable enemy pieces.",
            "evidence": ", ".join(
                f'{target["piece"]} on {target["square"]}'
                for target in valuable_targets
            ),
            "confidence": "Heuristic",
        })

    # 2. Pin: identify enemy pieces pinned to their king or queen.
    for square in chess.SQUARES:
        piece = board.piece_at(square)
        if not piece or piece.color != enemy or piece.piece_type == chess.KING:
            continue

        if board.is_pinned(enemy, square):
            patterns.append({
                "type": "Pin",
                "description": "An enemy piece is pinned along a line to its king.",
                "evidence": f'{piece.symbol().upper()} on {chess.square_name(square)}',
                "confidence": "High",
            })

    # 3. Hanging moved piece: opponent attacks it and it has fewer defenders.
    if moved_piece:
        attackers = board.attackers(enemy, moved_square)
        defenders = board.attackers(moving_color, moved_square)

        if attackers and len(attackers) > len(defenders):
            patterns.append({
                "type": "Potentially Hanging Piece",
                "description": "The moved piece is attacked by more enemy pieces than friendly defenders.",
                "evidence": f'{moved_piece.symbol().upper()} on {chess.square_name(moved_square)}',
                "confidence": "Heuristic",
            })

    # 4. Back-rank danger: king on its home rank with limited escape squares.
    enemy_king = board.king(enemy)

    if enemy_king is not None:
        king_rank = chess.square_rank(enemy_king)
        home_rank = 7 if enemy else 0

        if king_rank == home_rank:
            king_file = chess.square_file(enemy_king)
            escape_squares = []

            for file_offset in [-1, 0, 1]:
                for rank_offset in [-1, 0, 1]:
                    if file_offset == 0 and rank_offset == 0:
                        continue

                    file_index = king_file + file_offset
                    rank_index = king_rank + rank_offset

                    if 0 <= file_index <= 7 and 0 <= rank_index <= 7:
                        square = chess.square(file_index, rank_index)
                        if not board.is_attacked_by(moving_color, square):
                            escape_squares.append(square)

            if not escape_squares:
                patterns.append({
                    "type": "Back-Rank Danger",
                    "description": "The enemy king has no apparently safe adjacent escape square on its back rank.",
                    "evidence": f"King on {chess.square_name(enemy_king)}",
                    "confidence": "Heuristic",
                })

    return {
        "game_id": item.game_id,
        "move_number": item.move_number,
        "played_move": item.played_move,
        "best_move": item.best_move,
        "patterns": patterns,
    }


@router.post("/analyze")
def analyze_tactics(request: TacticalRequest):
    results = [classify_position(position) for position in request.positions]

    counts = {}
    for result in results:
        for pattern in result.get("patterns", []):
            name = pattern["type"]
            counts[name] = counts.get(name, 0) + 1

    return {
        "positions_checked": len(results),
        "positions_with_patterns": sum(bool(r.get("patterns")) for r in results),
        "pattern_counts": counts,
        "results": results,
    }
