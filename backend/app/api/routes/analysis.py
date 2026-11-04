
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.services.stockfish import analyze_game
from app.services.player_dna import get_player_dna
from app.services.phase_analytics import get_player_phase_analytics


router = APIRouter(
    prefix="/api/analysis",
    tags=["Stockfish Analysis"],
)


@router.post("/games/{game_id}")
def analyze_stored_game(
    game_id: int,
    depth: int = Query(default=12, ge=8, le=18),
    db: Session = Depends(get_db),
):
    """Run Stockfish analysis on a stored chess game."""

    try:
        result = analyze_game(
            db=db,
            game_id=game_id,
            depth=depth,
        )

        return {
            "message": "Stockfish analysis completed successfully.",
            **result,
        }

    except ValueError as error:
        db.rollback()
        raise HTTPException(
            status_code=404 if str(error) == "Game not found." else 400,
            detail=str(error),
        )

    except FileNotFoundError as error:
        db.rollback()
        raise HTTPException(
            status_code=503,
            detail=str(error),
        )

    except TimeoutError:
        db.rollback()
        raise HTTPException(
            status_code=504,
            detail="Stockfish analysis timed out. Retry at a lower depth.",
        )

    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Stockfish analysis failed. Check the backend terminal.",
        )


@router.get("/players/{username}/phases")
def get_player_phases(
    username: str,
    db: Session = Depends(get_db),
):
    """Return phase analytics from previously saved Stockfish evaluations."""

    try:
        return get_player_phase_analytics(db, username)

    except ValueError as error:
        raise HTTPException(
            status_code=404,
            detail=str(error),
        )

    except Exception:
        raise HTTPException(
            status_code=500,
            detail="Unable to calculate player phase analytics. Check the backend terminal.",
        )




@router.get("/players/{username}/dna")
def get_player_dna_profile(username: str, db: Session = Depends(get_db)):
    try:
        return get_player_dna(db, username)
    except ValueError as error:
        raise HTTPException(status_code=404, detail=str(error))
    except Exception as error:
        print(f"Player DNA calculation failed: {error}")
        raise HTTPException(
            status_code=500,
            detail="Unable to calculate Player DNA. Check the backend terminal.",
        )
