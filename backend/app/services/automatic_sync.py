import asyncio
import logging
import re
from datetime import datetime, timezone

from app.core.database import SessionLocal
from app.models import AppSettings
from app.services.chesscom import get_monthly_games, get_player_game_archives
from app.services.pgn_importer import import_monthly_games

logger = logging.getLogger(__name__)
_sync_lock = asyncio.Lock()


def _sync_config():
    with SessionLocal() as db:
        config = db.get(AppSettings, 1)
        if not config:
            return None
        return {
            "username": config.chesscom_username,
            "enabled": config.auto_sync_enabled,
            "interval": config.sync_interval_minutes,
            "last_sync_at": config.last_sync_at,
        }


def _save_status(status: str, message: str, imported: int = 0):
    with SessionLocal() as db:
        config = db.get(AppSettings, 1)
        if config:
            config.last_sync_at = datetime.now(timezone.utc)
            config.last_sync_status = status
            config.last_sync_message = message[:1000]
            config.games_imported_last_sync = imported
            db.commit()


async def sync_player_now(username: str | None = None) -> dict:
    if _sync_lock.locked():
        return {"status": "running", "message": "A sync is already in progress."}

    async with _sync_lock:
        config = _sync_config()
        account = (username or (config or {}).get("username") or "").strip().lower()
        if not account:
            raise ValueError("Set a Chess.com username in Settings before syncing.")

        try:
            archive_urls = await get_player_game_archives(account)
            month_keys = []
            for url in reversed(archive_urls):
                match = re.search(r"/(\d{4})/(\d{2})/?$", url)
                if match:
                    month_keys.append((int(match.group(1)), int(match.group(2))))
            # Re-fetch the latest two archive months to catch delayed Chess.com updates.
            month_keys = list(dict.fromkeys(month_keys))[:2]
            imported = skipped = failed = 0
            for year, month in month_keys:
                games = await get_monthly_games(account, year, month)
                result = await asyncio.to_thread(_import_games, games)
                imported += result["imported"]
                skipped += result["skipped"]
                failed += result["failed"]

            message = f"Checked {len(month_keys)} recent archive month(s): {imported} new, {skipped} already saved, {failed} failed."
            status = "success" if failed == 0 else "partial"
            _save_status(status, message, imported)
            return {"status": status, "message": message, "imported": imported, "skipped": skipped, "failed": failed}
        except Exception as error:
            logger.exception("Automatic Chess.com sync failed for %s", account)
            message = f"Sync failed: {type(error).__name__}. Check Chess.com availability and retry."
            _save_status("error", message)
            raise RuntimeError(message) from error


def _import_games(games: list) -> dict:
    with SessionLocal() as db:
        return import_monthly_games(db, games)


async def automatic_sync_loop():
    while True:
        try:
            config = _sync_config()
            if config and config["enabled"]:
                last = config["last_sync_at"]
                now = datetime.now(timezone.utc)
                if last is None or (now - last.replace(tzinfo=last.tzinfo or timezone.utc)).total_seconds() >= config["interval"] * 60:
                    await sync_player_now(config["username"])
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("Automatic sync scheduler iteration failed")
        await asyncio.sleep(30)
