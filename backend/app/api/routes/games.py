
import httpx

from fastapi import APIRouter, Depends, HTTPException
from starlette.concurrency import run_in_threadpool
from sqlalchemy import select, func, and_, or_
from sqlalchemy.orm import aliased
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.services.opening_analytics import get_opening_analytics
from app.models import Game, Move, Player

from app.services.chesscom import get_monthly_games
from app.services.pgn_importer import import_monthly_games
from app.services.player_statistics import get_player_statistics


router = APIRouter(
    prefix="/api/games",
    tags=["Games"]
)


@router.post("/import/{username}/{year}/{month}")
async def import_chesscom_month(
    username: str,
    year: int,
    month: int,
    db: Session = Depends(get_db),
):
    """
    Fetch a selected Chess.com monthly archive,
    parse PGNs, and save games and moves to PostgreSQL.
    """

    username = username.strip().lower()
    if not username or len(username) > 100:
        raise HTTPException(
            status_code=400,
            detail="Invalid Chess.com username."
        )

    if year < 2000 or year > 2100 or month < 1 or month > 12:
        raise HTTPException(
            status_code=400,
            detail="Invalid year or month."
        )

    try:
        games = await get_monthly_games(
            username,
            year,
            month
        )

    except ValueError as error:
        raise HTTPException(
            status_code=404,
            detail=str(error)
        )

    except httpx.HTTPStatusError as error:
        if error.response.status_code == 429:
            raise HTTPException(
                status_code=429,
                detail="Chess.com rate limit reached. Retry the import later.",
                headers={"Retry-After": error.response.headers.get("Retry-After", "60")},
            )
        raise HTTPException(
            status_code=502,
            detail="Chess.com returned an unsuccessful response."
        )

    except httpx.HTTPError:
        raise HTTPException(
            status_code=502,
            detail="Unable to retrieve games from Chess.com."
        )

    result = await run_in_threadpool(import_monthly_games, db, games)

    return {
        "message": "Monthly game import completed.",
        "username": username,
        "year": year,
        "month": month,
        **result,
    }


@router.get("/player/{username}")
def get_player_games(
    username: str,
    limit: int = 50,
    offset: int = 0,
    db: Session = Depends(get_db),
    opponent: str = "",
):
    """Retrieve imported games for a Chess.com player."""

    if not username.strip() or len(username) > 100:
        raise HTTPException(
            status_code=400,
            detail="Invalid username."
        )

    if limit < 1 or limit > 200 or offset < 0:
        raise HTTPException(
            status_code=400,
            detail="Limit must be 1–200 and offset cannot be negative."
        )
    if len(opponent) > 100:
        raise HTTPException(status_code=400, detail="Opponent search must be at most 100 characters.")

    player = db.scalar(
        select(Player).where(
            Player.username == username.strip().lower()
        )
    )

    if player is None:
        raise HTTPException(
            status_code=404,
            detail="Player not found in the database."
        )

    white_player = aliased(Player)
    black_player = aliased(Player)
    move_counts = (
        select(Move.game_id, func.count(Move.id).label("move_count"))
        .group_by(Move.game_id)
        .subquery()
    )
    player_opponent_filter = or_(
        and_(Game.white_player_id == player.id, black_player.username.ilike(f"%{opponent.strip()}%")),
        and_(Game.black_player_id == player.id, white_player.username.ilike(f"%{opponent.strip()}%")),
    ) if opponent.strip() else None
    games_query = (
        select(
            Game,
            white_player.username.label("white_username"),
            black_player.username.label("black_username"),
            func.coalesce(move_counts.c.move_count, 0).label("move_count"),
        )
        .outerjoin(white_player, Game.white_player_id == white_player.id)
        .outerjoin(black_player, Game.black_player_id == black_player.id)
        .outerjoin(move_counts, Game.id == move_counts.c.game_id)
        .where(
            (Game.white_player_id == player.id)
            | (Game.black_player_id == player.id)
        )
        .order_by(Game.played_at.desc())
        .offset(offset)
        .limit(limit)
    )

    if player_opponent_filter is not None:
        games_query = games_query.where(player_opponent_filter)

    games = db.execute(games_query).all()

    count_query = select(func.count(Game.id)).select_from(Game).outerjoin(
        white_player, Game.white_player_id == white_player.id
    ).outerjoin(
        black_player, Game.black_player_id == black_player.id
    ).where(
            (Game.white_player_id == player.id)
            | (Game.black_player_id == player.id)
        )
    if player_opponent_filter is not None:
        count_query = count_query.where(player_opponent_filter)
    total_games = db.scalar(count_query)

    results = []

    for game, white_username, black_username, move_count in games:

        results.append({
            "id": game.id,
            "chesscom_game_id": game.chesscom_game_id,
            "played_at": game.played_at,
            "white": white_username,
            "black": black_username,
            "result": game.result,
            "time_control": game.time_control,
            "termination": game.termination,
            "move_count": move_count,
            "source": game.source,
        })

    return {
        "username": player.username,
        "total_games": total_games or 0,
        "limit": limit,
        "offset": offset,
        "games": results,
    }



@router.get("/stats/{username}")
def get_player_stats(
    username: str,
    db: Session = Depends(get_db),
):
    """Return historical performance statistics for a player."""

    if not username.strip() or len(username) > 100:
        raise HTTPException(
            status_code=400,
            detail="Invalid username."
        )

    try:
        statistics = get_player_statistics(db, username)

        if statistics is None:
            raise HTTPException(
                status_code=404,
                detail="Player not found in the database."
            )

        return statistics

    except HTTPException:
        raise

    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Unable to calculate player statistics."
        )



@router.get("/openings/{username}")
def get_player_openings(username: str, db: Session = Depends(get_db)):
    try:
        return get_opening_analytics(db, username)
    except ValueError as error:
        raise HTTPException(status_code=404, detail=str(error))
    except Exception as error:
        print(f"Opening analytics failed: {error}")
        raise HTTPException(
            status_code=500,
            detail="Unable to calculate opening analytics. Check the backend terminal.",
        )
