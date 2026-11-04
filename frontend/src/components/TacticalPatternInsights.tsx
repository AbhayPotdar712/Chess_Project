import { useEffect, useState } from "react";
import "./TacticalPatternInsights.css";
import { getConfiguredUsername } from "../services/appSettings";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api").replace(/\/$/, "");

type Pattern = {
  type: string;
  description: string;
  evidence: string;
  confidence: string;
};

type Result = {
  game_id: number;
  move_number: number;
  played_move?: string;
  best_move?: string;
  patterns: Pattern[];
  error?: string;
};

type Analysis = {
  positions_checked: number;
  positions_with_patterns: number;
  pattern_counts: Record<string, number>;
  results: Result[];
};

function getGames(data: unknown): Record<string, unknown>[] {
  if (Array.isArray(data)) return data as Record<string, unknown>[];
  if (!data || typeof data !== "object") return [];

  const obj = data as Record<string, unknown>;
  for (const key of ["games", "items", "results", "data"]) {
    if (Array.isArray(obj[key])) return obj[key] as Record<string, unknown>[];
  }
  return [];
}

function getMoves(data: unknown): Record<string, unknown>[] {
  if (!data || typeof data !== "object") return [];
  const obj = data as Record<string, unknown>;

  if (Array.isArray(obj.moves)) return obj.moves as Record<string, unknown>[];
  if (obj.report) return getMoves(obj.report);

  return [];
}

export default function TacticalPatternInsights() {
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function run() {
      try {
        const username = await getConfiguredUsername();
        const gamesResponse = await fetch(
          `${API_BASE}/games/player/${encodeURIComponent(username)}?limit=50&offset=0`
        );

        if (!gamesResponse.ok) throw new Error("Unable to load game history.");

        const games = getGames(await gamesResponse.json());
        const ids = games
          .map((game) => Number(game.id ?? game.game_id))
          .filter((id) => Number.isInteger(id) && id > 0)
          .slice(0, 12);

        const reports = await Promise.all(ids.map(async (gameId) => {
          try {
            const response = await fetch(`${API_BASE}/reports/games/${gameId}`);
            if (!response.ok) return [];
            return getMoves(await response.json()).map((move) => ({
              game_id: gameId,
              move_number: Number(move.move_number ?? move.moveNumber ?? 0),
              fen_before: String(move.fen_before ?? ""),
              played_move: String(move.played_move ?? ""),
              best_move: String(move.best_move ?? ""),
            })).filter((move) =>
              move.move_number > 0 && move.fen_before && move.played_move
            );
          } catch {
            return [];
          }
        }));

        const positions = reports.flat().slice(0, 100);

        if (!positions.length) {
          throw new Error(
            "No analyzed reports with FEN positions were found. The game-report API must provide fen_before for each move."
          );
        }

        const response = await fetch(`${API_BASE}/tactics/analyze`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ positions }),
        });

        if (!response.ok) {
          const body = await response.json().catch(() => ({}));
          throw new Error(body.detail || "Tactical analysis request failed.");
        }

        const data = await response.json();
        if (active) setAnalysis(data as Analysis);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Tactical analysis failed.");
      } finally {
        if (active) setLoading(false);
      }
    }

    run();
    return () => { active = false; };
  }, []);

  return (
    <section className="tactical-panel">
      <div className="tactical-heading">
        <div>
          <span className="tactical-eyebrow">POSITION-BASED ANALYSIS</span>
          <h2>Tactical Pattern Recognition</h2>
          <p>Chess position heuristics from your available game reports.</p>
        </div>
        <span className="tactical-icon">♜</span>
      </div>

      {loading && <p className="tactical-message">Inspecting analyzed positions…</p>}
      {error && <p className="tactical-error">{error}</p>}

      {analysis && (
        <>
          <div className="tactical-stats">
            <div><strong>{analysis.positions_checked}</strong><span>Positions checked</span></div>
            <div><strong>{analysis.positions_with_patterns}</strong><span>Positions with patterns</span></div>
            <div><strong>{Object.values(analysis.pattern_counts).reduce((a, b) => a + b, 0)}</strong><span>Pattern detections</span></div>
          </div>

          {Object.keys(analysis.pattern_counts).length > 0 ? (
            <div className="tactical-pattern-grid">
              {Object.entries(analysis.pattern_counts).map(([name, count]) => (
                <div className="tactical-pattern-card" key={name}>
                  <strong>{count}</strong>
                  <span>{name}</span>
                </div>
              ))}
            </div>
          ) : (
            <p className="tactical-message">
              No supported tactical patterns were detected in this sample. This does not
              prove that the positions contain no tactical opportunities.
            </p>
          )}

          <div className="tactical-results">
            <h3>Detected positions</h3>
            {analysis.results.filter((result) => result.patterns.length > 0).slice(0, 12).map((result, index) => (
              <article className="tactical-result" key={`${result.game_id}-${result.move_number}-${index}`}>
                <div className="tactical-result-meta">
                  <strong>Game #{result.game_id} · Move {result.move_number}</strong>
                  <span>{result.played_move || "Move unavailable"}</span>
                </div>
                {result.patterns.map((pattern, patternIndex) => (
                  <div className="tactical-detail" key={`${pattern.type}-${patternIndex}`}>
                    <b>{pattern.type}</b>
                    <p>{pattern.description}</p>
                    <small>Evidence: {pattern.evidence} · {pattern.confidence}</small>
                  </div>
                ))}
              </article>
            ))}
          </div>
        </>
      )}

      <p className="tactical-footnote">
        These are heuristic detections, not full tactical proof. A detected pin or
        fork is not automatically a winning tactic. Confirm critical positions with
        Stockfish before drawing conclusions.
      </p>
    </section>
  );
}
