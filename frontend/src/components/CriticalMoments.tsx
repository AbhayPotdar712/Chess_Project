import type { GameReport, MoveAnalysis } from "../types/chess";
import { CRITICAL_MOMENT_THRESHOLDS } from "./diagnosticThresholds";
import "./CriticalMoments.css";

type MomentType = "Blunder" | "Mistake" | "Inaccuracy";

interface CriticalMoment {
  move: MoveAnalysis;
  type: MomentType;
  loss: number;
}

function classifyMove(move: MoveAnalysis): MomentType | null {
  if (move.is_analyzed === false || move.cp_loss == null) {
    return null;
  }

  const quality = String(move.move_quality ?? "").toLowerCase();
  const loss = Math.max(0, Number(move.cp_loss));

  if (quality.includes("blunder") || loss >= CRITICAL_MOMENT_THRESHOLDS.blunder) {
    return "Blunder";
  }

  if (quality.includes("mistake") || loss >= CRITICAL_MOMENT_THRESHOLDS.mistake) {
    return "Mistake";
  }

  if (quality.includes("inaccuracy") || loss >= CRITICAL_MOMENT_THRESHOLDS.inaccuracy) {
    return "Inaccuracy";
  }

  return null;
}

function CriticalMoments({ report }: { report: GameReport }) {
  const moments: CriticalMoment[] = report.moves
    .map((move) => {
      const type = classifyMove(move);

      if (!type || move.cp_loss == null) {
        return null;
      }

      return {
        move,
        type,
        loss: Math.max(0, Number(move.cp_loss)),
      };
    })
    .filter((moment): moment is CriticalMoment => moment !== null)
    .sort((a, b) => b.loss - a.loss);

  const counts = {
    Blunder: moments.filter((m) => m.type === "Blunder").length,
    Mistake: moments.filter((m) => m.type === "Mistake").length,
    Inaccuracy: moments.filter((m) => m.type === "Inaccuracy").length,
  };

  return (
    <section className="critical-moments">
      <div className="critical-header">
        <div>
          <span className="critical-eyebrow">GAME DIAGNOSTICS</span>
          <h2>Critical Moments</h2>
          <p>Moves where your play lost significant evaluation.</p>
        </div>
        <div className="critical-total">
          <strong>{moments.length}</strong>
          <span>Critical moves</span>
        </div>
      </div>

      <div className="critical-summary">
        <div className="critical-count blunder">
          <span>{counts.Blunder}</span>
          <small>Blunders</small>
        </div>
        <div className="critical-count mistake">
          <span>{counts.Mistake}</span>
          <small>Mistakes</small>
        </div>
        <div className="critical-count inaccuracy">
          <span>{counts.Inaccuracy}</span>
          <small>Inaccuracies</small>
        </div>
      </div>

      {moments.length === 0 ? (
        <div className="critical-empty">
          <span className="critical-empty-icon">✓</span>
          <div>
            <strong>No critical mistakes detected</strong>
            <p>
              {report.moves.some((move) => move.is_analyzed === false)
                ? "Some moves have not been analyzed yet. Analyze the complete game for a more reliable assessment."
                : "No analyzed moves crossed the current critical-move thresholds."}
            </p>
          </div>
        </div>
      ) : (
        <div className="critical-list">
          {moments.map(({ move, type, loss }) => (
            <article
              className={`critical-item ${type.toLowerCase()}`}
              key={move.ply}
            >
              <div className="critical-move-number">
                <span>{move.move_number}</span>
                <small>{move.color}</small>
              </div>

              <div className="critical-move-details">
                <div className="critical-move-heading">
                  <strong>{type}</strong>
                  <span>{loss.toFixed(0)} CPL</span>
                </div>

                <div className="critical-move-values">
                  <span>
                    Played: <strong>{move.played_move}</strong>
                  </span>
                  <span>
                    Best: <strong>{move.best_move ?? "Not available"}</strong>
                  </span>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <p className="critical-footnote">
        Classification uses stored Stockfish move quality when available;
        otherwise, thresholds of {CRITICAL_MOMENT_THRESHOLDS.inaccuracy}, {CRITICAL_MOMENT_THRESHOLDS.mistake} and {CRITICAL_MOMENT_THRESHOLDS.blunder} centipawns are used.
        These are configurable diagnostic thresholds, not universal chess
        standards.
      </p>
    </section>
  );
}

export default CriticalMoments;
