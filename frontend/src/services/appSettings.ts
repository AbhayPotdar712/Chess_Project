const API_BASE = (import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api").replace(/\/$/, "");
const ACTIVE_USERNAME_KEY = "chess-workspace-player";

export async function getConfiguredUsername(fallback = "the_morningstar07"): Promise<string> {
  const selectedPlayer = localStorage.getItem(ACTIVE_USERNAME_KEY)?.trim().toLowerCase();
  if (selectedPlayer) return selectedPlayer;
  try {
    const response = await fetch(`${API_BASE}/settings`);
    if (!response.ok) return fallback;
    const data = await response.json() as { chesscom_username?: string };
    return data.chesscom_username?.trim().toLowerCase() || fallback;
  } catch {
    return fallback;
  }
}

/** Return the primary player configured in Settings, ignoring workspace searches. */
export async function getPrimaryPlayerUsername(fallback = "the_morningstar07"): Promise<string> {
  try {
    const response = await fetch(`${API_BASE}/settings`);
    if (!response.ok) return fallback;
    const data = await response.json() as { chesscom_username?: string };
    return data.chesscom_username?.trim().toLowerCase() || fallback;
  } catch {
    return fallback;
  }
}

export function setActiveWorkspacePlayer(username: string) {
  const normalized = username.trim().toLowerCase();
  localStorage.setItem(ACTIVE_USERNAME_KEY, normalized);
  window.dispatchEvent(new Event("chess-workspace-player-updated"));
}
