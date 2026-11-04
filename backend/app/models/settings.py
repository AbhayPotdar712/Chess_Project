from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class AppSettings(Base):
    __tablename__ = "app_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    chesscom_username: Mapped[str] = mapped_column(String(100), default="the_morningstar07")
    auto_sync_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    sync_interval_minutes: Mapped[int] = mapped_column(Integer, default=60)
    last_sync_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_sync_status: Mapped[str] = mapped_column(String(20), default="never")
    last_sync_message: Mapped[str | None] = mapped_column(Text)
    games_imported_last_sync: Mapped[int] = mapped_column(Integer, default=0)


def utc_now() -> datetime:
    return datetime.now(timezone.utc)
