import { useState } from "react";
import "./AnalysisControls.css";

interface AnalysisControlsProps {
  gameId: number;
  onAnalysisComplete: () => Promise<void>;
}

const DEPTH_OPTIONS = [8, 12, 16, 18];

export default function AnalysisControls({ gameId, onAnalysisComplete }: AnalysisControlsProps) {
  const [depth, setDepth] = useState(12);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function startAnalysis() {
    setLoading(true);
    setMessage("");
    setError("");

    try {
      const configuredBase = import.meta.env.VITE_API_BASE_URL;
      const base = (configuredBase || "http://localhost:8000/api").replace(/\/+$/, "");

      const response = await fetch(
        `${base}/analysis/games/${gameId}?depth=${depth}`,
        { method: "POST" }
      );

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          result.detail || result.message || `Analysis failed (HTTP ${response.status}).`
        );
      }

      setMessage("Analysis completed. Refreshing the game report…");
      await onAnalysisComplete();
      setMessage("Analysis completed and report refreshed.");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "An unexpected error occurred during analysis."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="analysis-controls">
      <div className="analysis-controls-copy">
        <span className="analysis-controls-eyebrow">LOCAL STOCKFISH ENGINE</span>
        <h3>Engine Analysis</h3>
        <p>
          Run Stockfish on this game to generate move evaluations and
          recommended alternatives.
        </p>
      </div>

      <div className="analysis-controls-actions">
        <label className="analysis-depth-label">
          <span>Analysis depth</span>
          <select
            value={depth}
            onChange={(event) => setDepth(Number(event.target.value))}
            disabled={loading}
          >
            {DEPTH_OPTIONS.map((option) => (
              <option value={option} key={option}>
                Depth {option}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          className="analysis-start-button"
          onClick={startAnalysis}
          disabled={loading}
        >
          {loading ? (
            <>
              <span className="analysis-spinner" />
              Analyzing…
            </>
          ) : (
            "Run Stockfish Analysis"
          )}
        </button>
      </div>

      {message && <p className="analysis-success">{message}</p>}
      {error && <p className="analysis-error">{error}</p>}

      <div className="analysis-controls-note">
        Higher depth generally requires more computation time. Analysis runs
        locally using your configured Stockfish executable.
      </div>
    </section>
  );
}
