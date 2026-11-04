import AnalysisControls from "./AnalysisControls";
import CriticalMoments from "./CriticalMoments";
import { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Target,
  TrendingDown,
} from "lucide-react";

import { getGameReport, getOrAnalyzeGameReport } from "../services/api";
import GameReplay from "./GameReplay";
import EvaluationGraph from "./EvaluationGraph";
import type { GameReport, MoveQuality } from "../types/chess";

import "./GameReportPanel.css";

const qualityOrder: MoveQuality[] = [
  "Best",
  "Excellent",
  "Good",
  "Inaccuracy",
  "Mistake",
  "Blunder",
  "Mate score change",
];

function formatScore(score: number | null, mate?: number | null): string {
  if (mate !== null && mate !== undefined) return mate === 0 ? "M#" : `${mate > 0 ? "+" : ""}M${mate}`;
  if (score === null || score === undefined) return "—";

  const pawns = score / 100;
  return `${pawns > 0 ? "+" : ""}${pawns.toFixed(2)}`;
}

function qualityClass(quality: string): string {
  return quality.toLowerCase().replace(/\s+/g, "-");
}

interface GameReportPanelProps {
  initialGameId?: number | null;
}

export default function GameReportPanel({ initialGameId = null }: GameReportPanelProps) {
  const [gameId, setGameId] = useState(initialGameId === null ? "7" : String(initialGameId));
  const [report, setReport] = useState<GameReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function refreshReport() {
    if (!report) return;
    const updated = await getGameReport(report.game_id);
    setReport(updated);
  }

  async function loadReport() {
    const id = Number(gameId);

    if (!Number.isInteger(id) || id <= 0) {
      setError("Enter a valid positive game ID.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const data = await getOrAnalyzeGameReport(id);
      setReport(data);
    } catch (err: unknown) {
      setReport(null);

      if (
        typeof err === "object" &&
        err !== null &&
        "response" in err
      ) {
        const response = (
          err as {
            response?: {
              data?: { detail?: string };
              status?: number;
            };
          }
        ).response;

        setError(
          response?.data?.detail ||
            `Unable to load the report (HTTP ${response?.status ?? "error"}).`
        );
      } else {
        setError("Cannot connect to the Chess Intelligence API.");
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (initialGameId === null) return;

    let cancelled = false;

    const loadSelectedGame = async () => {
      setLoading(true);
      setError("");
      setReport(null);

      try {
        const data = await getOrAnalyzeGameReport(initialGameId);

        if (!cancelled) {
          setReport(data);
        }
      } catch (err: unknown) {
        if (cancelled) return;

        const detail =
          typeof err === "object" && err !== null && "response" in err
            ? (
                err as {
                  response?: {
                    data?: { detail?: string };
                    status?: number;
                  };
                }
              ).response
            : undefined;

        setError(
          detail?.data?.detail ||
            `Unable to load game ${initialGameId} (HTTP ${detail?.status ?? "connection error"}).`
        );
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    // Start asynchronous state updates after the effect returns.
    void Promise.resolve().then(() => {
      if (!cancelled) {
        void loadSelectedGame();
      }
    });

    return () => {
      cancelled = true;
    };
  }, [initialGameId]);

  const totalClassified = report
    ? qualityOrder.reduce(
        (total, quality) =>
          total + (report.move_quality_counts[quality] || 0),
        0
      )
    : 0;

  return (
    <section className="game-report">
      <div className="report-heading">
        <div>
          <span className="report-eyebrow">STOCKFISH ANALYTICS</span>
          <h2>Game Performance Report</h2>
          <p>
            Detailed move quality and player performance analysis. Scores are from White&apos;s perspective.
          </p>
        </div>

        <div className="report-engine">
          <span className="engine-indicator" />
          Stockfish Analysis
        </div>
      </div>

      <form
        className="report-search"
        onSubmit={(event) => {
          event.preventDefault();
          void loadReport();
        }}
      >
        <label htmlFor="game-id">Game ID</label>

        <input
          id="game-id"
          type="number"
          min="1"
          value={gameId}
          onChange={(event) => setGameId(event.target.value)}
          placeholder="Enter game ID"
        />

        <button type="submit" disabled={loading}>
          {loading ? (
            <>
              <RefreshCw size={16} className="spin" />
              Analysing...
            </>
          ) : (
            <>
              <Activity size={16} />
              Load Report
            </>
          )}
        </button>
      </form>

      {error && (
        <div className="report-error" role="alert">
          <AlertTriangle size={18} />
          {error}
        </div>
      )}

      {!report && !loading && !error && (
        <div className="report-empty">
          <Target size={34} />
          <h3>Ready to analyse</h3>
          <p>
            Enter a stored game ID to view its Stockfish performance report.
          </p>
        </div>
      )}

      {loading && (
        <div className="report-loading">
          <RefreshCw size={24} className="spin" />
          <p>Retrieving game analysis...</p>
        </div>
      )}

      {report && !loading && (
        <>
          <div className="report-metrics">
            <MetricCard
              icon={<Target size={19} />}
              label="Overall Accuracy"
              value={report.summary.overall_accuracy == null ? "—" : `${report.summary.overall_accuracy.toFixed(2)}%`}
            />

            <MetricCard
              icon={<Activity size={19} />}
              label="Moves Analysed"
              value={String(report.summary.total_moves_analyzed)}
            />

            <MetricCard
              icon={<TrendingDown size={19} />}
              label="Average CPL"
              value={report.summary.average_centipawn_loss == null ? "—" : `${report.summary.average_centipawn_loss.toFixed(2)} (${report.summary.cpl_sample_size})`}
            />

            <MetricCard
              icon={<CheckCircle2 size={19} />}
              label="Result"
              value={report.result || "Unknown"}
            />
          </div>

          <GameReplay key={report.game_id} report={report} />
      <AnalysisControls gameId={report.game_id} onAnalysisComplete={refreshReport} />
      <EvaluationGraph report={report} />
      <CriticalMoments report={report} />

          <div className="player-performance">
            <PlayerCard name="White" performance={report.white} />
            <PlayerCard name="Black" performance={report.black} />
          </div>

          <div className="report-section">
            <div className="report-section-heading">
              <div>
                <h3>Move Quality Distribution</h3>
                <p>{totalClassified} classified moves</p>
              </div>
            </div>

            <div className="quality-distribution">
              {qualityOrder.map((quality) => {
                const count =
                  report.move_quality_counts[quality] || 0;

                const percentage = totalClassified
                  ? (count / totalClassified) * 100
                  : 0;

                return (
                  <div className="quality-row" key={quality}>
                    <span
                      className={`quality-label ${qualityClass(quality)}`}
                    >
                      {quality}
                    </span>

                    <div className="quality-track">
                      <div
                        className={`quality-fill ${qualityClass(quality)}`}
                        style={{ width: `${percentage}%` }}
                      />
                    </div>

                    <span className="quality-count">{count}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="report-section">
            <div className="report-section-heading">
              <div>
                <h3>Move-by-Move Analysis</h3>
                <p>
                  Engine recommendation compared with the played move.
                </p>
              </div>
            </div>

            <div className="move-table-wrapper">
              <table className="move-table">
                <thead>
                  <tr>
                    <th>Ply</th>
                    <th>Player</th>
                    <th>Played</th>
                    <th>Best Move</th>
                    <th>Before</th>
                    <th>After</th>
                    <th>Loss</th>
                    <th>Quality</th>
                  </tr>
                </thead>

                <tbody>
                  {report.moves.map((move) => (
                    <tr key={move.ply}>
                      <td>{move.ply}</td>
                      <td className="player-cell">
                        <span
                          className={`player-dot ${move.color}`}
                        />
                        {move.color}
                      </td>
                      <td className="move-notation">
                        {move.played_move}
                      </td>
                      <td className="move-notation">
                        {move.best_move || "—"}
                      </td>
                      <td>{formatScore(move.score_before_cp, move.mate_before)}</td>
                      <td>{formatScore(move.score_after_cp, move.mate_after)}</td>
                      <td>{move.cp_loss ?? "—"}</td>
                      <td>
                        <span
                          className={`quality-badge ${qualityClass(move.move_quality)}`}
                        >
                          {move.move_quality}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <p className="report-disclaimer">
            Accuracy is calculated using the project's custom
            centipawn-loss metric. It is not the official Chess.com
            accuracy formula.
          </p>
        </>
      )}
    </section>
  );
}

function MetricCard({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="report-metric-card">
      <div className="metric-icon">{icon}</div>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function PlayerCard({
  name,
  performance,
}: {
  name: string;
  performance: GameReport["white"];
}) {
  return (
    <div className="player-performance-card">
      <div className="player-card-heading">
        <h3>{name}</h3>
        <span>{performance.moves_analyzed} moves</span>
      </div>

      <strong className="player-accuracy">
        {performance.accuracy == null ? "—" : `${performance.accuracy.toFixed(2)}%`}
      </strong>

      <span className="player-card-caption">Custom accuracy</span>

      <div className="player-cpl">
        Average centipawn loss:
        <strong>
          {performance.average_centipawn_loss == null ? "—" : `${performance.average_centipawn_loss.toFixed(2)} (${performance.cpl_sample_size})`}
        </strong>
      </div>
    </div>
  );
}
