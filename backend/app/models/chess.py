
from datetime import datetime, timezone

from sqlalchemy import (
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


class Player(Base):
    __tablename__ = "players"

    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(
        String(100), unique=True, index=True
    )
    display_name: Mapped[str | None] = mapped_column(String(150))
    country: Mapped[str | None] = mapped_column(String(10))
    rapid_rating: Mapped[int | None] = mapped_column(Integer)
    blitz_rating: Mapped[int | None] = mapped_column(Integer)
    bullet_rating: Mapped[int | None] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )

    white_games: Mapped[list["Game"]] = relationship(
        back_populates="white_player",
        foreign_keys="Game.white_player_id",
    )
    black_games: Mapped[list["Game"]] = relationship(
        back_populates="black_player",
        foreign_keys="Game.black_player_id",
    )


class Opening(Base):
    __tablename__ = "openings"

    id: Mapped[int] = mapped_column(primary_key=True)
    eco: Mapped[str] = mapped_column(String(10), index=True)
    name: Mapped[str] = mapped_column(String(200))
    variation: Mapped[str | None] = mapped_column(String(200))

    games: Mapped[list["Game"]] = relationship(
        back_populates="opening"
    )


class Game(Base):
    __tablename__ = "games"

    id: Mapped[int] = mapped_column(primary_key=True)
    chesscom_game_id: Mapped[str | None] = mapped_column(
        String(150), unique=True, index=True
    )
    white_player_id: Mapped[int | None] = mapped_column(
        ForeignKey("players.id")
    )
    black_player_id: Mapped[int | None] = mapped_column(
        ForeignKey("players.id")
    )
    opening_id: Mapped[int | None] = mapped_column(
        ForeignKey("openings.id")
    )
    played_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True)
    )
    time_control: Mapped[str | None] = mapped_column(String(50))
    result: Mapped[str | None] = mapped_column(String(20))
    termination: Mapped[str | None] = mapped_column(String(100))
    pgn: Mapped[str | None] = mapped_column(Text)
    source: Mapped[str] = mapped_column(
        String(30), default="pgn_import"
    )

    white_player: Mapped["Player | None"] = relationship(
        back_populates="white_games",
        foreign_keys=[white_player_id],
    )
    black_player: Mapped["Player | None"] = relationship(
        back_populates="black_games",
        foreign_keys=[black_player_id],
    )
    opening: Mapped["Opening | None"] = relationship(
        back_populates="games"
    )
    moves: Mapped[list["Move"]] = relationship(
        back_populates="game",
        cascade="all, delete-orphan",
        order_by="Move.ply",
    )
    evaluations: Mapped[list["EngineEvaluation"]] = relationship(
        back_populates="game",
        cascade="all, delete-orphan",
    )


class Move(Base):
    __tablename__ = "moves"
    __table_args__ = (
        UniqueConstraint("game_id", "ply", name="uq_game_ply"),
        Index("ix_moves_game_ply", "game_id", "ply"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    game_id: Mapped[int] = mapped_column(
        ForeignKey("games.id", ondelete="CASCADE")
    )
    ply: Mapped[int] = mapped_column(Integer)
    move_number: Mapped[int] = mapped_column(Integer)
    color: Mapped[str] = mapped_column(String(10))
    san: Mapped[str] = mapped_column(String(30))
    uci: Mapped[str] = mapped_column(String(10))
    fen: Mapped[str] = mapped_column(Text)

    game: Mapped["Game"] = relationship(back_populates="moves")


class EngineEvaluation(Base):
    __tablename__ = "engine_evaluations"

    id: Mapped[int] = mapped_column(primary_key=True)
    game_id: Mapped[int] = mapped_column(
        ForeignKey("games.id", ondelete="CASCADE"),
        index=True,
    )
    move_id: Mapped[int | None] = mapped_column(
        ForeignKey("moves.id", ondelete="CASCADE")
    )
    engine_name: Mapped[str] = mapped_column(
        String(100), default="Stockfish"
    )
    engine_version: Mapped[str | None] = mapped_column(String(50))
    depth: Mapped[int | None] = mapped_column(Integer)
    score_cp: Mapped[int | None] = mapped_column(Integer)
    score_after_cp: Mapped[int | None] = mapped_column(Integer)
    mate_in: Mapped[int | None] = mapped_column(Integer)
    mate_after_in: Mapped[int | None] = mapped_column(Integer)
    best_move: Mapped[str | None] = mapped_column(String(10))
    cp_loss: Mapped[int | None] = mapped_column(Integer)
    move_quality: Mapped[str | None] = mapped_column(String(30))
    evaluated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(timezone.utc)
    )

    game: Mapped["Game"] = relationship(
        back_populates="evaluations"
    )
