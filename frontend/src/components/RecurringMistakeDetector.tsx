import { useEffect, useState } from "react";
import "./RecurringMistakeDetector.css";
import { CRITICAL_MOMENT_THRESHOLDS } from "./diagnosticThresholds";
import { getConfiguredUsername } from "../services/appSettings";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api").replace(/\/$/, "");

type Mistake = {
  gameId: number;
  moveNumber: number;
  playedMove: string;
  bestMove: string;
  cpLoss: number;
  quality: string;
  phase: string;
  category: "Inaccuracy" | "Mistake" | "Blunder";
};

type Summary = {
  gamesReviewed: number;
  analyzedGames: number;
  mistakes: Mistake[];
  skippedGames: number;
};

function findGameArray(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) {
    return value.filter((item): item is Record<string, unknown> =>
      !!item && typeof item === "object"
    );
  }

  if (!value || typeof value !== "object") return [];

  const obj = value as Record<string, unknown>;

  for (const key of ["games", "items", "results", "data"]) {
    const result = findGameArray(obj[key]);
    if (result.length) return result;
  }

  return [];
}

function getGameId(game: Record<string, unknown>): number | undefined {
  const raw = game.id ?? game.game_id;
  const id = Number(raw);
  return Number.isInteger(id) && id > 0 ? id : undefined;
}

function getMoves(payload: unknown): Record<string, unknown>[] {
  if (!payload || typeof payload !== "object") return [];
  const obj = payload as Record<string, unknown>;

  if (Array.isArray(obj.moves)) {
    return obj.moves.filter((m): m is Record<string, unknown> =>
      !!m && typeof m === "object"
    );
  }

  if (obj.report && typeof obj.report === "object") {
    return getMoves(obj.report);
  }

  return [];
}

function numberValue(obj: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = Number(obj[key]);
    if (obj[key] !== null && obj[key] !== undefined && Number.isFinite(value)) return value;
  }
  return undefined;
}

function classify(cpLoss: number): Mistake["category"] | undefined {
  if (cpLoss >= CRITICAL_MOMENT_THRESHOLDS.blunder) return "Blunder";
  if (cpLoss >= CRITICAL_MOMENT_THRESHOLDS.mistake) return "Mistake";
  if (cpLoss >= CRITICAL_MOMENT_THRESHOLDS.inaccuracy) return "Inaccuracy";
  return undefined;
}

function phaseFor(moveNumber: number) {
  if (moveNumber <= 10) return "Opening";
  if (moveNumber <= 30) return "Middlegame";
  return "Endgame";
}

export default function RecurringMistakeDetector() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    async function analyzeGames() {
      try {
        const username = await getConfiguredUsername();
        const response = await fetch(
          `${API_BASE}/games/player/${encodeURIComponent(username)}?limit=50&offset=0`
        );
        if (!response.ok) throw new Error(`Game history returned ${response.status}`);

        const payload = await response.json();
        const games = findGameArray(payload);
        const ids = games.map(getGameId).filter((id): id is number => id !== undefined);

        if (!ids.length) {
          throw new Error("No game IDs were found in the game-history response.");
        }

        const reports = await Promise.all(
          ids.slice(0, 12).map(async (gameId) => {
            try {
              const reportResponse = await fetch(`${API_BASE}/reports/games/${gameId}`);
              if (!reportResponse.ok) return { gameId, moves: [], skipped: true };

              const report = await reportResponse.json();
              return { gameId, moves: getMoves(report), skipped: false };
            } catch {
              return { gameId, moves: [], skipped: true };
            }
          })
        );

        const mistakes: Mistake[] = [];
        let analyzedGames = 0;

        for (const report of reports) {
          if (report.skipped || !report.moves.length) continue;
          analyzedGames++;

          for (const move of report.moves) {
            const cpLoss = numberValue(move, ["cp_loss", "centipawn_loss", "centipawnLoss"]);
            if (cpLoss === undefined || cpLoss < CRITICAL_MOMENT_THRESHOLDS.inaccuracy) continue;

            const category = classify(cpLoss);
            if (!category) continue;

            const moveNumber = numberValue(move, ["move_number", "moveNumber", "ply"]) ?? 1;

            mistakes.push({
              gameId: report.gameId,
              moveNumber,
              playedMove: String(move.played_move ?? move.move ?? "Unknown"),
              bestMove: String(move.best_move ?? "Not available"),
              cpLoss,
              quality: String(move.move_quality ?? category),
              phase: phaseFor(moveNumber),
              category,
            });
          }
        }

        if (active) {
          setSummary({
            gamesReviewed: reports.length,
            analyzedGames,
            mistakes: mistakes.sort((a, b) => b.cpLoss - a.cpLoss),
            skippedGames: reports.filter((r) => r.skipped || !r.moves.length).length,
          });
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : "Could not analyze your games.");
      } finally {
        if (active) setLoading(false);
      }
    }

    analyzeGames();
    return () => { active = false; };
  }, []);

  if (loading) {
    return (
      <section className="mistake-panel">
        <h2>Recurring Mistake Detector</h2>
        <p className="mistake-muted">Reviewing your recent game reports…</p>
      </section>
    );
  }

  if (error) {
    return (
      <section className="mistake-panel">
        <h2>Recurring Mistake Detector</h2>
        <p className="mistake-error">{error}</p>
      </section>
    );
  }

  const mistakes = summary?.mistakes ?? [];
  const counts = {
    Blunder: mistakes.filter((m) => m.category === "Blunder").length,
    Mistake: mistakes.filter((m) => m.category === "Mistake").length,
    Inaccuracy: mistakes.filter((m) => m.category === "Inaccuracy").length,
  };

  const phaseCounts = ["Opening", "Middlegame", "Endgame"].map((phase) => ({
    phase,
    count: mistakes.filter((m) => m.phase === phase).length,
  }));

  const worstPhase = [...phaseCounts].sort((a, b) => b.count - a.count)[0];
  const hasErrors = mistakes.length > 0;

  return (
    <section className="mistake-panel">
      <div className="mistake-heading">
        <div>
          <span className="mistake-eyebrow">GAME QUALITY INTELLIGENCE</span>
          <h2>Recurring Mistake Detector</h2>
          <p>Patterns found in your available analyzed game reports.</p>
        </div>
        <span className="mistake-symbol">⌁</span>
      </div>

      <div className="mistake-summary">
        <div><strong>{summary?.analyzedGames ?? 0}</strong><span>Analyzed games</span></div>
        <div><strong>{mistakes.length}</strong><span>Errors found</span></div>
        <div><strong>{counts.Blunder}</strong><span>Blunders</span></div>
      </div>

      {!hasErrors ? (
        <p className="mistake-muted">
          No moves meeting the configured {CRITICAL_MOMENT_THRESHOLDS.inaccuracy}-centipawn-loss threshold were found
          in the analyzed reports reviewed.
        </p>
      ) : (
        <>
          <div className="mistake-severity-grid">
            <div className="mistake-severity blunder">
              <strong>{counts.Blunder}</strong><span>Blunders · {CRITICAL_MOMENT_THRESHOLDS.blunder}+ CPL</span>
            </div>
            <div className="mistake-severity mistake">
              <strong>{counts.Mistake}</strong><span>Mistakes · {CRITICAL_MOMENT_THRESHOLDS.mistake}–{CRITICAL_MOMENT_THRESHOLDS.blunder - 1} CPL</span>
            </div>
            <div className="mistake-severity inaccuracy">
              <strong>{counts.Inaccuracy}</strong><span>Inaccuracies · {CRITICAL_MOMENT_THRESHOLDS.inaccuracy}–{CRITICAL_MOMENT_THRESHOLDS.mistake - 1} CPL</span>
            </div>
          </div>

          <div className="mistake-phase-section">
            <h3>Errors by game phase</h3>
            {phaseCounts.map((item) => (
              <div className="mistake-phase-row" key={item.phase}>
                <span>{item.phase}</span>
                <div className="mistake-bar-track">
                  <div
                    className="mistake-bar-fill"
                    style={{ width: `${mistakes.length ? (item.count / mistakes.length) * 100 : 0}%` }}
                  />
                </div>
                <strong>{item.count}</strong>
              </div>
            ))}
            <p className="mistake-insight">
              {worstPhase.count > 0
                ? `${worstPhase.phase} has the most recorded errors in this sample.`
                : "No phase-specific error concentration was found."}
            </p>
          </div>

          <div className="mistake-examples">
            <h3>Highest centipawn-loss moves</h3>
            {mistakes.slice(0, 8).map((mistake, index) => (
              <div className="mistake-example" key={`${mistake.gameId}-${mistake.moveNumber}-${index}`}>
                <div>
                  <strong>{mistake.category}</strong>
                  <span>Game #{mistake.gameId} · Move {mistake.moveNumber} · {mistake.phase}</span>
                  <small>Played: {mistake.playedMove} · Best: {mistake.bestMove}</small>
                </div>
                <b>{Math.round(mistake.cpLoss)} CPL</b>
              </div>
            ))}
          </div>
        </>
      )}

      <p className="mistake-footnote">
        Sample: up to 12 recent game reports. Thresholds are configurable diagnostic
        rules, not universal chess standards. This detector measures evaluation loss;
        it does not yet identify the tactical cause of each error.
        {summary?.skippedGames ? ` ${summary.skippedGames} reports were unavailable or had no analyzed moves.` : ""}
      </p>
    </section>
  );
}
