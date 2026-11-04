from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models import AppSettings
from app.services.automatic_sync import sync_player_now

router = APIRouter(prefix="/api/settings", tags=["Settings"])


class SettingsUpdate(BaseModel):
    chesscom_username: str = Field(min_length=1, max_length=100)
    auto_sync_enabled: bool
    sync_interval_minutes: int = Field(ge=1, le=1440)

    @field_validator("sync_interval_minutes")
    @classmethod
    def validate_sync_interval(cls, value: int) -> int:
        allowed_intervals = {1, 5, 15, 30, 60, 180, 360, 1440}
        if value not in allowed_intervals:
            raise ValueError("Choose a supported sync interval.")
        return value


def _get_or_create(db: Session) -> AppSettings:
    config = db.get(AppSettings, 1)
    if config is None:
        config = AppSettings(id=1)
        db.add(config)
        db.commit()
        db.refresh(config)
    return config


def _serialize(config: AppSettings) -> dict:
    return {
        "chesscom_username": config.chesscom_username,
        "auto_sync_enabled": config.auto_sync_enabled,
        "sync_interval_minutes": config.sync_interval_minutes,
        "last_sync_at": config.last_sync_at.isoformat() if config.last_sync_at else None,
        "last_sync_status": config.last_sync_status,
        "last_sync_message": config.last_sync_message,
        "games_imported_last_sync": config.games_imported_last_sync,
    }


@router.get("")
def read_settings(db: Session = Depends(get_db)):
    return _serialize(_get_or_create(db))


@router.put("")
def update_settings(payload: SettingsUpdate, db: Session = Depends(get_db)):
    username = payload.chesscom_username.strip().lower()
    if not username or any(character.isspace() for character in username):
        raise HTTPException(status_code=400, detail="Enter a valid Chess.com username.")
    config = _get_or_create(db)
    config.chesscom_username = username
    config.auto_sync_enabled = payload.auto_sync_enabled
    config.sync_interval_minutes = payload.sync_interval_minutes
    db.commit()
    db.refresh(config)
    return _serialize(config)


@router.post("/sync")
async def sync_now():
    try:
        return await sync_player_now()
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error
    except RuntimeError as error:
        raise HTTPException(status_code=502, detail=str(error)) from error
