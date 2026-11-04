"""Preview or apply local opening classifications to unlinked games."""

import argparse

from app.core.database import SessionLocal
from app.services.opening_classifier import classify_unlinked_games


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Commit the classifications; default is a rollback-only preview.",
    )
    args = parser.parse_args()

    db = SessionLocal()
    try:
        result = classify_unlinked_games(db)
        if args.apply:
            db.commit()
            print("Opening classifications committed.")
        else:
            db.rollback()
            print("Preview only; no database changes committed.")
        print(result)
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    main()
