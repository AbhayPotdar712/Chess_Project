from collections import Counter, defaultdict

from sqlalchemy import or_, select
from sqlalchemy.orm import Session, joinedload

from app.models import Game, Player


def classify_time_control(value: str | None) -> str:
    """Classify Chess.com time controls using their base time."""

    if not value or value.strip() in ("", "-"):
        return "Unknown"

    value = value.strip()

    # Daily controls can use formats such as 1/86400.
    if "/" in value:
        return "Daily"

    try:
        base_time = int(value.split("+")[0])

        if base_time < 180:
            return "Bullet"
        elif base_time < 600:
            return "Blitz"
        else:
            return "Rapid"

    except (ValueError, IndexError):
        return "Unknown"


def get_player_statistics(db: Session, username: str) -> dict:
    username = username.strip().lower()

    player = db.scalar(
        select(Player).where(Player.username == username)
    )

    if player is None:
        return None

    statement = (
        select(Game)
        .options(
            joinedload(Game.white_player),
            joinedload(Game.black_player),
        )
        .where(
            or_(
                Game.white_player_id == player.id,
                Game.black_player_id == player.id,
            )
        )
        .order_by(Game.played_at.asc())
    )

    games = db.scalars(statement).unique().all()

    results = Counter()
    color_results = {
        "White": Counter(),
        "Black": Counter(),
    }
    time_controls = Counter()
    monthly = defaultdict(Counter)

    for game in games:
        is_white = game.white_player_id == player.id
        color = "White" if is_white else "Black"

        if game.result == "1/2-1/2":
            result = "Draw"
        elif (
            (is_white and game.result == "1-0")
            or (not is_white and game.result == "0-1")
        ):
            result = "Win"
        elif game.result in ("1-0", "0-1"):
            result = "Loss"
        else:
            result = "Unfinished"

        results[result] += 1
        color_results[color][result] += 1

        time_class = classify_time_control(game.time_control)
        time_controls[time_class] += 1

        if game.played_at:
            month = game.played_at.strftime("%Y-%m")
            monthly[month][result] += 1

    completed = (
        results["Win"] + results["Loss"] + results["Draw"]
    )

    win_rate = (
        round(results["Win"] / completed * 100, 2)
        if completed else 0
    )

    monthly_trends = []

    for month in sorted(monthly):
        values = monthly[month]
        month_completed = (
            values["Win"] + values["Loss"] + values["Draw"]
        )

        monthly_trends.append({
            "month": month,
            "games": sum(values.values()),
            "wins": values["Win"],
            "losses": values["Loss"],
            "draws": values["Draw"],
            "win_rate": round(
                values["Win"] / month_completed * 100, 2
            ) if month_completed else 0,
        })

    def color_summary(color):
        values = color_results[color]
        total = values["Win"] + values["Loss"] + values["Draw"]

        return {
            "games": sum(values.values()),
            "wins": values["Win"],
            "losses": values["Loss"],
            "draws": values["Draw"],
            "win_rate": round(
                values["Win"] / total * 100, 2
            ) if total else 0,
        }

    return {
        "username": player.username,
        "total_games": len(games),
        "completed_games": completed,
        "wins": results["Win"],
        "losses": results["Loss"],
        "draws": results["Draw"],
        "unfinished": results["Unfinished"],
        "win_rate": win_rate,
        "loss_rate": round(
            results["Loss"] / completed * 100, 2
        ) if completed else 0,
        "draw_rate": round(
            results["Draw"] / completed * 100, 2
        ) if completed else 0,
        "color_performance": {
            "white": color_summary("White"),
            "black": color_summary("Black"),
        },
        "time_control_distribution": dict(time_controls),
        "monthly_performance": monthly_trends,
    }
