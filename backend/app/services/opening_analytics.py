import io
import re
from collections import defaultdict

import chess.pgn
from sqlalchemy import text
from sqlalchemy.orm import Session


def name_from_url(value: str) -> str:
    from urllib.parse import urlparse, unquote

    if not value:
        return ""

    slug = unquote(urlparse(value).path.rstrip("/").split("/")[-1])
    if not slug or slug.lower() in {"undefined", "unknown"}:
        return ""

    name = re.sub(r"[-_]+", " ", slug).strip()
    replacements = {
        "Queens Pawn": "Queen's Pawn",
        "Kings Pawn": "King's Pawn",
        "Queens Gambit": "Queen's Gambit",
        "Kings Gambit": "King's Gambit",
        "Kings Indian": "King's Indian",
        "Queens Indian": "Queen's Indian",
        "Nimzo Indian": "Nimzo-Indian",
    }

    for old_name, new_name in replacements.items():
        name = re.sub(re.escape(old_name), new_name, name, flags=re.IGNORECASE)

    return name




def get_opening_analytics(db: Session, username: str) -> dict:
    player = db.execute(
        text("""
            SELECT id, username
            FROM players
            WHERE LOWER(username) = LOWER(:username)
            LIMIT 1
        """),
        {"username": username},
    ).mappings().first()

    if player is None:
        raise ValueError("Player not found.")

    games = db.execute(
        text("""
            SELECT g.id, g.pgn, g.result, g.white_player_id, g.black_player_id,
                   g.opening_id, o.eco AS linked_eco,
                   o.name AS linked_opening_name,
                   o.variation AS linked_variation,
                   COALESCE(mc.move_count, 0) AS move_count
            FROM games AS g
            LEFT JOIN openings AS o ON o.id = g.opening_id
            LEFT JOIN (
                SELECT game_id, COUNT(*) AS move_count
                FROM moves GROUP BY game_id
            ) AS mc ON mc.game_id = g.id
            WHERE g.white_player_id = :player_id
               OR g.black_player_id = :player_id
            ORDER BY g.played_at
        """),
        {"player_id": player["id"]},
    ).mappings().all()

    if not games:
        raise ValueError("No games found for this player.")

    opening_stats = defaultdict(
        lambda: {
            "games": 0,
            "wins": 0,
            "losses": 0,
            "draws": 0,
            "white_games": 0,
            "white_wins": 0,
            "black_games": 0,
            "black_wins": 0,
            "total_moves": 0,
            "eco_codes": set(),
        }
    )

    total_wins = 0
    total_losses = 0
    total_draws = 0
    parsed_games = 0
    classified_games = 0

    for row in games:
        pgn_text = row["pgn"]

        if not pgn_text:
            continue

        opening_name = (row["linked_opening_name"] or "").strip()
        linked_variation = (row["linked_variation"] or "").strip()
        eco = (row["linked_eco"] or "").strip()
        headers = {}

        if not opening_name:
            try:
                game = chess.pgn.read_game(io.StringIO(pgn_text))
            except Exception:
                continue
            if game is None or game.errors:
                continue
            headers = game.headers

        parsed_games += 1

        if opening_name and linked_variation:
            opening_name = f"{opening_name}: {linked_variation}"

        if not opening_name:
            opening_name = headers.get("Opening", "").strip()
        variation = headers.get("Variation", "").strip()
        eco = eco or headers.get("ECO", "").strip()

        if not opening_name:
            opening_name = name_from_url(headers.get("ECOUrl", ""))

        if opening_name.lower() in {
            "undefined", "unknown", "unclassified", "none", "?"
        }:
            opening_name = ""

        if opening_name:
            if variation and variation.lower() not in opening_name.lower():
                opening_name = f"{opening_name} – {variation}"
        else:
            opening_name = "Unclassified"

        if opening_name != "Unclassified":
            classified_games += 1

        is_white = row["white_player_id"] == player["id"]
        player_color = "white" if is_white else "black"

        result = row["result"]

        if result == "1-0":
            winner = "white"
        elif result == "0-1":
            winner = "black"
        else:
            winner = "draw"

        if winner == "draw":
            player_result = "draw"
            total_draws += 1
        elif (winner == "white") == is_white:
            player_result = "win"
            total_wins += 1
        else:
            player_result = "loss"
            total_losses += 1

        stats = opening_stats[opening_name]
        stats["games"] += 1
        result_key = {
            "win": "wins",
            "loss": "losses",
            "draw": "draws",
        }[player_result]
        stats[result_key] += 1
        stats[player_color + "_games"] += 1

        if player_result == "win":
            stats[player_color + "_wins"] += 1

        if eco and eco != "UNK":
            stats["eco_codes"].add(eco)

        stats["total_moves"] += int(row["move_count"] or 0)

    openings = []

    for name, stats in opening_stats.items():
        count = stats["games"]

        openings.append({
            "name": name,
            "games": count,
            "wins": stats["wins"],
            "losses": stats["losses"],
            "draws": stats["draws"],
            "win_rate": round(stats["wins"] / count * 100, 2),
            "white_games": stats["white_games"],
            "white_wins": stats["white_wins"],
            "white_win_rate": (
                round(stats["white_wins"] / stats["white_games"] * 100, 2)
                if stats["white_games"] else None
            ),
            "black_games": stats["black_games"],
            "black_wins": stats["black_wins"],
            "black_win_rate": (
                round(stats["black_wins"] / stats["black_games"] * 100, 2)
                if stats["black_games"] else None
            ),
            "average_plies": round(stats["total_moves"] / count, 1),
            "eco_codes": sorted(stats["eco_codes"]),
        })

    openings.sort(key=lambda item: item["games"], reverse=True)

    completed_games = total_wins + total_losses + total_draws

    return {
        "username": player["username"],
        "total_games_in_database": len(games),
        "parsed_games": parsed_games,
        "classified_games": classified_games,
        "unclassified_games": parsed_games - classified_games,
        "completed_games": completed_games,
        "wins": total_wins,
        "losses": total_losses,
        "draws": total_draws,
        "overall_win_rate": (
            round(total_wins / completed_games * 100, 2)
            if completed_games else 0
        ),
        "openings_count": len(openings),
        "openings": openings,
        "data_note": (
            "Opening names use stored classifications and PGN headers. "
            "Unmatched games remain Unclassified; move-sequence matching "
            "uses the local CC0 Lichess ECO reference. "
            "Win rates are calculated from completed game results."
        ),
    }
