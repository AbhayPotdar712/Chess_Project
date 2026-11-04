
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.services.game_report import generate_game_report


router = APIRouter(
    prefix="/api/reports",
    tags=["Game Reports"]
)


@router.get("/games/{game_id}")
def get_game_report(
    game_id: int,
    db: Session = Depends(get_db)
):
    try:
        return generate_game_report(db, game_id)

    except ValueError as error:
        message = str(error)

        if message == "Game not found.":
            raise HTTPException(
                status_code=404,
                detail=message
            )

        raise HTTPException(
            status_code=409,
            detail=message
        )

    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Unable to generate the game report."
        )
