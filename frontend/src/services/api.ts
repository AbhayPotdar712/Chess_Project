
import axios from "axios";

import type {
  GameReport,
  HealthResponse,
  PlayerStatistics,
  PlayerPhaseAnalytics,
  PlayerDna,
  OpeningAnalytics,
} from "../types/chess";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ||
  "http://localhost:8000/api";

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  headers: {
    "Content-Type": "application/json",
  },
});

// Check whether the backend is running.
export async function checkBackendHealth(): Promise<HealthResponse> {
  const response = await api.get<HealthResponse>("/health");
  return response.data;
}

// Retrieve a complete Stockfish game performance report.
export async function getGameReport(
  gameId: number
): Promise<GameReport> {
  const response = await api.get<GameReport>(
    `/reports/games/${gameId}`
  );

  return response.data;
}

export default api;

// Retrieve historical player statistics from the local database.
export async function getPlayerStatistics(
  username: string
): Promise<PlayerStatistics> {
  const response = await api.get<PlayerStatistics>(
    `/games/stats/${encodeURIComponent(username)}`
  );

  return response.data;
}


export async function getPlayerPhaseAnalytics(
  username: string,
): Promise<PlayerPhaseAnalytics> {
  const response = await api.get<PlayerPhaseAnalytics>(
    `/analysis/players/${encodeURIComponent(username)}/phases`,
  );
  return response.data;
}


export async function getPlayerDna(username: string): Promise<PlayerDna> {
  const response = await api.get<PlayerDna>(
    `/analysis/players/${encodeURIComponent(username)}/dna`,
  );
  return response.data;
}


export async function getOpeningAnalytics(
  username: string,
): Promise<OpeningAnalytics> {
  const response = await api.get<OpeningAnalytics>(
    `/games/openings/${encodeURIComponent(username)}`,
  );
  return response.data;
}

export interface RecentGame {
  id: number;
  white: string | null;
  black: string | null;
  result: string | null;
  time_control: string | null;
  played_at: string | null;
}

export async function getRecentGames(username: string, limit = 5): Promise<RecentGame[]> {
  const response = await api.get<{ games: RecentGame[] }>(
    `/games/player/${encodeURIComponent(username)}`,
    { params: { limit, offset: 0 } },
  );
  return response.data.games;
}


// Retrieve a report, generating it with local Stockfish when it does not exist.
export async function getOrAnalyzeGameReport(
  gameId: number,
  depth = 12,
): Promise<GameReport> {
  try {
    return await getGameReport(gameId);
  } catch (error) {
    if (!axios.isAxiosError(error)) {
      throw error;
    }

    const needsAnalysis = error.response?.status === 404 || (
      error.response?.status === 409 &&
      String(error.response.data?.detail ?? '').toLowerCase().includes('no stockfish evaluations')
    );
    if (!needsAnalysis) throw error;

    // Existing backend endpoint runs Stockfish and stores the evaluation.
    await api.post(
      `/analysis/games/${gameId}?depth=${depth}`,
    );

    return await getGameReport(gameId);
  }
}
