"""Create a custom-format PostgreSQL backup using a matching pg_dump."""

import re
import shutil
import subprocess
from datetime import datetime
from pathlib import Path

from sqlalchemy import text

from app.core.database import engine, settings


def matching_pg_dump(server_major: int) -> str:
    candidates = [
        f"/opt/homebrew/opt/postgresql@{server_major}/bin/pg_dump",
        shutil.which("pg_dump"),
    ]
    for candidate in candidates:
        if not candidate or not Path(candidate).is_file():
            continue
        version = subprocess.run(
            [candidate, "--version"], capture_output=True, text=True, check=True
        ).stdout
        found = re.search(r"\(PostgreSQL\) (\d+)", version)
        if found and int(found.group(1)) == server_major:
            return candidate
    raise RuntimeError(f"No pg_dump binary matching PostgreSQL {server_major} was found.")


def main() -> None:
    with engine.connect() as connection:
        server_version = int(connection.execute(text("SHOW server_version_num")).scalar())
    server_major = server_version // 10000
    pg_dump = matching_pg_dump(server_major)
    target_dir = Path(__file__).resolve().parents[1] / "data" / "backups"
    target_dir.mkdir(parents=True, exist_ok=True)
    target = target_dir / f"chess-project-{datetime.now().astimezone():%Y%m%d-%H%M%S}.dump"
    database_url = settings.DATABASE_URL.replace("postgresql+psycopg://", "postgresql://", 1)
    subprocess.run(
        [pg_dump, "--dbname", database_url, "--format=custom", "--file", str(target)],
        check=True,
    )
    print(f"Database backup saved: {target}")


if __name__ == "__main__":
    main()
