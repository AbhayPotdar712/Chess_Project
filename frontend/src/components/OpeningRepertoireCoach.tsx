import { useEffect, useMemo, useState } from "react";
import "./OpeningRepertoireCoach.css";
import { getConfiguredUsername } from "../services/appSettings";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api").replace(/\/$/, "");

type Opening = {
  name: string;
  eco: string;
  games: number;
  wins: number;
  losses: number;
  draws: number;
  whiteGames: number;
  whiteWins: number;
  blackGames: number;
  blackWins: number;
  winRate: number;
};

function numeric(obj: Record<string, unknown>, keys: string[], fallback = 0): number {
  for (const key of keys) {
    const value = obj[key];
    if (value !== undefined && value !== null && Number.isFinite(Number(value))) {
      return Number(value);
    }
  }
  return fallback;
}

function textValue(obj: Record<string, unknown>, keys: string[], fallback: string): string {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === "string" && value.trim()) return value;
  }
  return fallback;
}

function findOpeningArray(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) {
    return value.filter((item): item is Record<string, unknown> =>
      !!item && typeof item === "object"
    );
  }

  if (!value || typeof value !== "object") return [];

  const obj = value as Record<string, unknown>;
  const preferred = [
    "openings", "opening_stats", "opening_performance",
    "results", "items", "data",
  ];

  for (const key of preferred) {
    if (Array.isArray(obj[key])) {
      return (obj[key] as unknown[]).filter(
        (item): item is Record<string, unknown> => !!item && typeof item === "object"
      );
    }
  }

  for (const nested of Object.values(obj)) {
    const found = findOpeningArray(nested);
    if (found.length) return found;
  }

  return [];
}

function normalizeOpening(obj: Record<string, unknown>): Opening {
  const games = numeric(obj, ["total_games", "games", "game_count", "total"]);
  const wins = numeric(obj, ["wins", "win_count"]);
  const losses = numeric(obj, ["losses", "loss_count"]);
  const draws = numeric(obj, ["draws", "draw_count"]);

  const whiteGames = numeric(obj, ["white_games", "games_as_white"]);
  const whiteWins = numeric(obj, ["white_wins", "wins_as_white"]);
  const blackGames = numeric(obj, ["black_games", "games_as_black"]);
  const blackWins = numeric(obj, ["black_wins", "wins_as_black"]);

  const explicitRate = obj.win_rate ?? obj.win_percentage ?? obj.win_percent;
  const winRate = explicitRate !== undefined
    ? numeric(obj, ["win_rate", "win_percentage", "win_percent"])
    : games > 0 ? (wins / games) * 100 : 0;

  return {
    name: textValue(obj, ["opening", "name", "opening_name", "variation"], "Unclassified opening"),
    eco: textValue(obj, ["eco", "eco_code"], "—"),
    games,
    wins,
    losses,
    draws,
    whiteGames,
    whiteWins,
    blackGames,
    blackWins,
    winRate: Math.max(0, Math.min(100, winRate)),
  };
}

export default function OpeningRepertoireCoach() {
  const [openings, setOpenings] = useState<Opening[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    getConfiguredUsername().then(username => fetch(`${API_BASE}/games/openings/${encodeURIComponent(username)}`))
      .then(async (response) => {
        if (!response.ok) throw new Error(`Opening analytics returned ${response.status}`);
        return response.json();
      })
      .then((payload) => {
        if (!active) return;
        const rows = findOpeningArray(payload)
          .map(normalizeOpening)
          .filter((opening) => opening.games > 0)
          .sort((a, b) => b.games - a.games);

        setOpenings(rows);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "Could not load opening statistics.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => { active = false; };
  }, []);

  const totalGames = openings.reduce((sum, item) => sum + item.games, 0);

  const usefulOpenings = openings.filter((opening) => opening.name !== "Unclassified opening");
  const mostPlayed = usefulOpenings[0];

  const weakOpening = useMemo(() => {
    return usefulOpenings
      .filter((opening) => opening.games >= 5)
      .sort((a, b) => a.winRate - b.winRate)[0];
  }, [usefulOpenings]);

  const whiteGames = openings.reduce((sum, item) => sum + item.whiteGames, 0);
  const whiteWins = openings.reduce((sum, item) => sum + item.whiteWins, 0);
  const blackGames = openings.reduce((sum, item) => sum + item.blackGames, 0);
  const blackWins = openings.reduce((sum, item) => sum + item.blackWins, 0);

  return (
    <section className="repertoire-panel">
      <div className="repertoire-heading">
        <div>
          <span className="repertoire-eyebrow">OPENING INTELLIGENCE</span>
          <h2>Opening Repertoire Coach</h2>
          <p>Understand which openings you play and how your results compare.</p>
        </div>
        <span className="repertoire-icon">♟</span>
      </div>

      {loading && <p className="repertoire-state">Loading your opening repertoire…</p>}
      {error && <p className="repertoire-error">{error}</p>}

      {!loading && !error && openings.length === 0 && (
        <p className="repertoire-state">
          No opening records were returned. Import games with opening or ECO headers
          to build your repertoire.
        </p>
      )}

      {!loading && !error && openings.length > 0 && (
        <>
          <div className="repertoire-stats">
            <div><strong>{totalGames.toLocaleString()}</strong><span>Opening-tagged games</span></div>
            <div><strong>{usefulOpenings.length}</strong><span>Classified openings</span></div>
            <div><strong>{mostPlayed?.games ?? 0}</strong><span>Games in most-played opening</span></div>
          </div>

          <div className="repertoire-color-grid">
            <div className="repertoire-color-card">
              <span>White</span>
              <strong>{whiteGames ? `${((whiteWins / whiteGames) * 100).toFixed(1)}%` : "—"}</strong>
              <small>{whiteWins} wins from {whiteGames} games</small>
            </div>
            <div className="repertoire-color-card">
              <span>Black</span>
              <strong>{blackGames ? `${((blackWins / blackGames) * 100).toFixed(1)}%` : "—"}</strong>
              <small>{blackWins} wins from {blackGames} games</small>
            </div>
          </div>

          <div className="repertoire-insights">
            <div>
              <span className="repertoire-eyebrow">MOST PLAYED</span>
              <strong>{mostPlayed?.name ?? "Not available"}</strong>
              <small>{mostPlayed ? `${mostPlayed.eco} · ${mostPlayed.games} games` : ""}</small>
            </div>
            <div>
              <span className="repertoire-eyebrow">REVIEW CANDIDATE</span>
              <strong>{weakOpening?.name ?? "Not enough data"}</strong>
              <small>
                {weakOpening
                  ? `${weakOpening.winRate.toFixed(1)}% win rate across ${weakOpening.games} games`
                  : "At least five games per opening are required for this comparison."}
              </small>
            </div>
          </div>

          <div className="repertoire-table-wrap">
            <h3>Your opening results</h3>
            <table className="repertoire-table">
              <thead>
                <tr>
                  <th>Opening</th>
                  <th>Games</th>
                  <th>W / D / L</th>
                  <th>Win rate</th>
                </tr>
              </thead>
              <tbody>
                {usefulOpenings.slice(0, 12).map((opening, index) => (
                  <tr key={`${opening.eco}-${opening.name}-${index}`}>
                    <td>
                      <strong>{opening.name}</strong>
                      <small>{opening.eco}</small>
                    </td>
                    <td>{opening.games}</td>
                    <td>{opening.wins} / {opening.draws} / {opening.losses}</td>
                    <td>
                      <div className="repertoire-rate">
                        <span>{opening.winRate.toFixed(1)}%</span>
                        <div><i style={{ width: `${opening.winRate}%` }} /></div>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="repertoire-note">
            Win rates are descriptive, not proof of opening quality. Results depend on
            opponent strength, sample size, time control and player familiarity.
            Openings with fewer than five games are excluded from the review-candidate comparison.
          </p>
        </>
      )}
    </section>
  );
}
