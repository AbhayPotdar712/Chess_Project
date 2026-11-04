
import httpx

CHESSCOM_BASE_URL = "https://api.chess.com/pub"

HEADERS = {
    "User-Agent": "ChessIntelligence/1.0 (Local Chess Analytics)"
}


async def get_player_profile(username: str) -> dict:
    """Retrieve a public Chess.com player profile."""

    username = username.strip().lower()
    url = f"{CHESSCOM_BASE_URL}/player/{username}"

    async with httpx.AsyncClient(timeout=20.0) as client:
        response = await client.get(url, headers=HEADERS)

        if response.status_code == 404:
            raise ValueError("Chess.com player not found.")

        response.raise_for_status()
        profile = response.json()

    country_url = profile.get("country")
    country_code = (
        country_url.rstrip("/").split("/")[-1]
        if country_url else None
    )

    return {
        "username": profile.get("username", username).lower(),
        "display_name": profile.get("name"),
        "country": country_code,
        "avatar": profile.get("avatar"),
        "title": profile.get("title"),
        "joined": profile.get("joined"),
        "followers": profile.get("followers"),
        "url": profile.get("url"),
    }


async def get_player_game_archives(username: str) -> list:
    """Retrieve all available monthly game archive URLs."""

    username = username.strip().lower()
    url = f"{CHESSCOM_BASE_URL}/player/{username}/games/archives"

    async with httpx.AsyncClient(timeout=20.0) as client:
        response = await client.get(url, headers=HEADERS)
        response.raise_for_status()

        data = response.json()

    return data.get("archives", [])


async def get_monthly_games(
    username: str,
    year: int,
    month: int
) -> list:
    """Retrieve all games from a specific Chess.com archive month."""

    username = username.strip().lower()
    url = (
        f"{CHESSCOM_BASE_URL}/player/{username}"
        f"/games/{year}/{month:02d}"
    )

    async with httpx.AsyncClient(timeout=30.0) as client:
        response = await client.get(url, headers=HEADERS)

        if response.status_code == 404:
            raise ValueError("Game archive not found for this month.")

        response.raise_for_status()
        data = response.json()

    return data.get("games", [])
