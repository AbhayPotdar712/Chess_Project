
import httpx

from fastapi import APIRouter, Depends, HTTPException, Query
from starlette.concurrency import run_in_threadpool
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models import Game, Player

from app.services.chesscom import (
    get_player_profile,
    get_player_game_archives,
    get_monthly_games,
)
from app.services.pgn_importer import import_monthly_games


router = APIRouter(
    prefix="/api/players",
    tags=["Players"]
)


@router.get("/{username}/sync-plan")
async def get_player_sync_plan(
    username: str,
    mode: str = Query("recent", pattern="^(recent|full)$"),
    skip_recent: bool = Query(False),
    db: Session = Depends(get_db),
):
    """Return a list of archive months to sync, excluding cached history."""
    username = normalize_username(username)
    try:
        archives = await get_player_game_archives(username)
        months = []
        for archive in archives:
            parts = archive.rstrip("/").split("/")
            try:
                year, month = int(parts[-2]), int(parts[-1])
            except (IndexError, ValueError):
                continue
            if year >= 2000 and 1 <= month <= 12:
                months.append((year, month))

        all_months = sorted(set(months), reverse=True)
        recent_months = set(all_months[:3])
        existing_dates = db.scalars(
            select(Game.played_at)
            .join(
                Player,
                or_(Game.white_player_id == Player.id, Game.black_player_id == Player.id),
            )
            .where(Player.username == username, Game.played_at.is_not(None))
        ).all()
        cached_months = {(played_at.year, played_at.month) for played_at in existing_dates}
        cached_months_in_archives = sorted(cached_months.intersection(all_months), reverse=True)
        cached_months_skipped = sum(
            1 for month_key in all_months
            if month_key not in recent_months and month_key in cached_months
        ) if mode == "full" else 0
        months = (
            all_months[:3]
            if mode == "recent"
            else [
                month_key for month_key in all_months
                if (not skip_recent or month_key not in recent_months)
                and (month_key in recent_months or month_key not in cached_months)
            ]
        )

        return {
            "username": username,
            "mode": mode,
            "skip_recent": skip_recent,
            "total_archive_months": len(all_months),
            "cached_archive_months": len(cached_months_in_archives),
            "cached_months": [{"year": year, "month": month} for year, month in cached_months_in_archives],
            "months": [{"year": year, "month": month} for year, month in months],
            "cached_months_skipped": cached_months_skipped,
        }
    except httpx.HTTPStatusError as error:
        if error.response.status_code == 429:
            raise HTTPException(
                status_code=429,
                detail="Chess.com rate limit reached. Wait before syncing this player again.",
                headers={"Retry-After": error.response.headers.get("Retry-After", "60")},
            ) from error
        raise HTTPException(status_code=502, detail="Chess.com returned an unsuccessful response.") from error
    except httpx.HTTPError as error:
        raise HTTPException(status_code=502, detail="Unable to retrieve Chess.com archives.") from error


@router.post("/{username}/sync/{year}/{month}")
async def sync_player_archive_month(
    username: str,
    year: int,
    month: int,
    db: Session = Depends(get_db),
):
    """Fetch and import one Chess.com archive month as a short request."""
    username = normalize_username(username)
    if year < 2000 or not 1 <= month <= 12:
        raise HTTPException(status_code=400, detail="Invalid archive month.")
    try:
        games = await get_monthly_games(username, year, month)
        summary = await run_in_threadpool(import_monthly_games, db, games)
        return {"year": year, "month": month, **summary}
    except ValueError as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
    except httpx.HTTPStatusError as error:
        if error.response.status_code == 429:
            raise HTTPException(
                status_code=429,
                detail="Chess.com rate limit reached. Wait before syncing this archive again.",
                headers={"Retry-After": error.response.headers.get("Retry-After", "60")},
            ) from error
        raise HTTPException(status_code=502, detail="Chess.com returned an unsuccessful response.") from error
    except httpx.HTTPError as error:
        raise HTTPException(status_code=502, detail="Unable to retrieve the Chess.com archive.") from error


@router.post("/{username}/sync")
async def sync_player_workspace(
    username: str,
    mode: str = Query("recent", pattern="^(recent|full)$"),
    db: Session = Depends(get_db),
):
    """Import recent archives quickly or fill uncached archive history."""
    username = normalize_username(username)
    try:
        profile = await get_player_profile(username)
        saved_profile = await run_in_threadpool(save_player_profile, db, profile)
        archives = await get_player_game_archives(username)
        months = []
        for archive in reversed(archives):
            parts = archive.rstrip("/").split("/")
            try:
                year, month = int(parts[-2]), int(parts[-1])
            except (IndexError, ValueError):
                continue
            if year >= 2000 and 1 <= month <= 12:
                months.append((year, month))
        months = sorted(set(months), reverse=True)
        available_months = len(months)
        recent_months = set(months[:3])
        if mode == "recent":
            months = months[:3]

        existing_dates = db.scalars(
            select(Game.played_at)
            .join(
                Player,
                or_(Game.white_player_id == Player.id, Game.black_player_id == Player.id),
            )
            .where(Player.username == username, Game.played_at.is_not(None))
        ).all()
        cached_months = {(played_at.year, played_at.month) for played_at in existing_dates}
        if mode == "full":
            months = [month for month in months if month in recent_months or month not in cached_months]

        archives_to_fetch = len(months)
        imported = skipped = failed = 0
        for year, month in months:
            games = await get_monthly_games(username, year, month)
            summary = await run_in_threadpool(import_monthly_games, db, games)
            imported += summary["imported"]
            skipped += summary["skipped"]
            failed += summary["failed"]
        return {
            "message": "Chess.com archive sync finished.",
            "player": saved_profile,
            "mode": mode,
            "archives_checked": archives_to_fetch,
            "archives_skipped_from_cache": max(0, available_months - archives_to_fetch) if mode == "full" else 0,
            "imported": imported,
            "skipped": skipped,
            "failed": failed,
        }
    except ValueError as error:
        raise HTTPException(status_code=404, detail=str(error)) from error
    except httpx.HTTPStatusError as error:
        if error.response.status_code == 429:
            raise HTTPException(
                status_code=429,
                detail="Chess.com rate limit reached. Wait before searching this player again.",
                headers={"Retry-After": error.response.headers.get("Retry-After", "60")},
            ) from error
        raise HTTPException(status_code=502, detail="Chess.com returned an unsuccessful response.") from error
    except httpx.HTTPError as error:
        raise HTTPException(status_code=502, detail="Unable to retrieve Chess.com profile or archives.") from error


def normalize_username(username: str) -> str:
    normalized = username.strip().lower()
    if not normalized or len(normalized) > 100:
        raise HTTPException(status_code=400, detail="Invalid Chess.com username.")
    return normalized


def save_player_profile(db: Session, profile: dict) -> dict:
    try:
        player = db.scalar(
            select(Player).where(Player.username == profile["username"])
        )
        if player is None:
            player = Player(username=profile["username"])
            db.add(player)
        player.display_name = profile["display_name"]
        player.country = profile["country"]
        db.commit()
        db.refresh(player)
        return {
            "id": player.id,
            "username": player.username,
            "display_name": player.display_name,
            "country": player.country,
            "avatar": profile.get("avatar"),
            "title": profile.get("title"),
            "joined": profile.get("joined"),
            "followers": profile.get("followers"),
            "url": profile.get("url"),
        }
    except Exception as error:
        db.rollback()
        raise


@router.get("/{username}")
async def fetch_and_save_player(
    username: str,
    db: Session = Depends(get_db)
):
    """Fetch a Chess.com profile and save it to PostgreSQL."""

    username = normalize_username(username)

    try:
        profile = await get_player_profile(username)

    except ValueError as error:
        raise HTTPException(status_code=404, detail=str(error))

    except httpx.HTTPStatusError as error:
        if error.response.status_code == 429:
            raise HTTPException(
                status_code=429,
                detail="Chess.com rate limit reached. Retry the request later.",
                headers={"Retry-After": error.response.headers.get("Retry-After", "60")},
            )
        raise HTTPException(
            status_code=502,
            detail="Chess.com returned an unsuccessful response."
        )

    except httpx.HTTPError:
        raise HTTPException(
            status_code=502,
            detail="Unable to retrieve player profile from Chess.com."
        )

    try:
        player = await run_in_threadpool(save_player_profile, db, profile)

    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Unable to save player to the database."
        )

    return {
        "message": "Chess.com profile retrieved and saved.",
        "player": {
            **player,
        }
    }


@router.get("/{username}/archives")
async def fetch_player_archives(username: str):
    """Retrieve all available monthly game archives."""

    username = normalize_username(username)

    try:
        archives = await get_player_game_archives(username)

        return {
            "username": username,
            "total_archives": len(archives),
            "archives": archives,
        }

    except httpx.HTTPStatusError as error:
        if error.response.status_code == 404:
            raise HTTPException(
                status_code=404,
                detail="Chess.com player or archives not found."
            )
        if error.response.status_code == 429:
            raise HTTPException(
                status_code=429,
                detail="Chess.com rate limit reached. Retry the request later.",
                headers={"Retry-After": error.response.headers.get("Retry-After", "60")},
            )

        raise HTTPException(
            status_code=502,
            detail="Chess.com returned an unsuccessful response."
        )

    except httpx.HTTPError:
        raise HTTPException(
            status_code=502,
            detail="Unable to retrieve game archives from Chess.com."
        )


@router.get("/{username}/games/{year}/{month}")
async def fetch_monthly_games(
    username: str,
    year: int,
    month: int
):
    """Retrieve game summaries from a selected archive month."""

    username = normalize_username(username)

    if year < 2000 or year > 2100 or month < 1 or month > 12:
        raise HTTPException(
            status_code=400,
            detail="Invalid year or month."
        )

    try:
        games = await get_monthly_games(username, year, month)

        summaries = []

        for game in games:
            white = game.get("white", {})
            black = game.get("black", {})

            summaries.append({
                "game_id": game.get("uuid"),
                "url": game.get("url"),
                "end_time": game.get("end_time"),
                "time_control": game.get("time_control"),
                "time_class": game.get("time_class"),
                "rated": game.get("rated"),
                "rules": game.get("rules"),
                "white": {
                    "username": white.get("username"),
                    "rating": white.get("rating"),
                    "result": white.get("result"),
                },
                "black": {
                    "username": black.get("username"),
                    "rating": black.get("rating"),
                    "result": black.get("result"),
                },
                "pgn_available": bool(game.get("pgn")),
            })

        return {
            "username": username,
            "year": year,
            "month": month,
            "total_games": len(summaries),
            "games": summaries,
        }

    except ValueError as error:
        raise HTTPException(status_code=404, detail=str(error))

    except httpx.HTTPStatusError:
        raise HTTPException(
            status_code=502,
            detail="Chess.com returned an unsuccessful response."
        )

    except httpx.HTTPError:
        raise HTTPException(
            status_code=502,
            detail="Unable to retrieve monthly games from Chess.com."
        )
