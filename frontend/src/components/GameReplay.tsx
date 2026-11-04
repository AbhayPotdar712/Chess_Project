import { useMemo, useState } from "react";
import { Chess } from "chess.js";
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  RotateCcw,
} from "lucide-react";
import type { GameReport, MoveAnalysis } from "../types/chess";
import "./GameReplay.css";

interface PositionSnapshot {
  fen: string;
  move: MoveAnalysis | null;
  from: string | null;
  to: string | null;
}

interface GameReplayProps {
  report: GameReport;
}

const files = ["a", "b", "c", "d", "e", "f", "g", "h"];

const pieceSymbols: Record<string, string> = {
  wk: "♔", wq: "♕", wr: "♖", wb: "♗", wn: "♘", wp: "♙",
  bk: "♚", bq: "♛", br: "♜", bb: "♝", bn: "♞", bp: "♟",
};

function scoreText(score: number | null | undefined): string {
  if (score === null || score === undefined) return "Not available";
  const value = score / 100;
  return `${value > 0 ? "+" : ""}${value.toFixed(2)}`;
}

function qualityClass(quality: string): string {
  return quality.toLowerCase().replace(/\s+/g, "-");
}

export default function GameReplay({ report }: GameReplayProps) {
  const [activePly, setActivePly] = useState(0);

  const replay = useMemo(() => {
    const chess = new Chess();
    const positions: PositionSnapshot[] = [{
      fen: chess.fen(),
      move: null,
      from: null,
      to: null,
    }];

    let invalidMove: string | null = null;

    const orderedMoves = [...report.moves].sort((a, b) => a.ply - b.ply);

    for (const item of orderedMoves) {
      try {
        const played = chess.move(item.played_move);
        positions.push({
          fen: chess.fen(),
          move: item,
          from: played.from,
          to: played.to,
        });
      } catch {
        invalidMove = `Could not reconstruct the position after ply ${item.ply} (${item.played_move}). The report may contain gaps in its analyzed moves.`;
        break;
      }
    }

    return { positions, invalidMove, orderedMoves };
  }, [report.moves]);

  const safePly = Math.min(activePly, replay.positions.length - 1);
  const position = replay.positions[safePly];
  const chess = useMemo(() => new Chess(position.fen), [position.fen]);
  const board = chess.board();
  const currentMove = position.move;
  const totalPlies = replay.positions.length - 1;

  const goTo = (ply: number) => {
    setActivePly(Math.max(0, Math.min(totalPlies, ply)));
  };

  return (
    <section className="game-replay">
      <div className="replay-heading">
        <div>
          <span className="replay-eyebrow">POSITION EXPLORER</span>
          <h3>Interactive Game Replay</h3>
          <p>Step through the analyzed game and inspect each position.</p>
        </div>
        <div className="replay-counter">
          PLY <strong>{safePly}</strong> / {totalPlies}
        </div>
      </div>

      {replay.invalidMove && (
        <div className="replay-warning" role="status">
          {replay.invalidMove}
        </div>
      )}

      <div className="replay-layout">
        <div className="replay-board-column">
          <div className="replay-board-frame">
            <div className="replay-rank-labels" aria-hidden="true">
              {[8, 7, 6, 5, 4, 3, 2, 1].map((rank) => (
                <span key={rank}>{rank}</span>
              ))}
            </div>

            <div className="replay-board">
              {board.map((row, rowIndex) =>
                row.map((piece, colIndex) => {
                  const square = `${files[colIndex]}${8 - rowIndex}`;
                  const isDark = (rowIndex + colIndex) % 2 === 1;
                  const isLastMove =
                    square === position.from || square === position.to;

                  const symbol = piece
                    ? pieceSymbols[`${piece.color}${piece.type}`]
                    : "";

                  return (
                    <div
                      key={square}
                      className={[
                        "replay-square",
                        isDark ? "dark" : "light",
                        isLastMove ? "last-move" : "",
                      ].filter(Boolean).join(" ")}
                      aria-label={`${square}${piece ? ` ${piece.color === "w" ? "white" : "black"} ${piece.type}` : " empty"}`}
                    >
                      {symbol && (
                        <span className={`replay-piece ${piece?.color === "w" ? "white-piece" : "black-piece"}`}>
                          {symbol}
                        </span>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <div className="replay-file-labels" aria-hidden="true">
              {files.map((file) => <span key={file}>{file}</span>)}
            </div>
          </div>

          <div className="replay-controls">
            <button type="button" onClick={() => goTo(0)} disabled={safePly === 0} aria-label="First position">
              <ChevronsLeft size={17} />
            </button>
            <button type="button" onClick={() => goTo(safePly - 1)} disabled={safePly === 0} aria-label="Previous move">
              <ChevronLeft size={19} />
            </button>
            <button type="button" onClick={() => goTo(safePly + 1)} disabled={safePly >= totalPlies} aria-label="Next move">
              <ChevronRight size={19} />
            </button>
            <button type="button" onClick={() => goTo(totalPlies)} disabled={safePly >= totalPlies} aria-label="Last position">
              <ChevronsRight size={17} />
            </button>
            <button type="button" onClick={() => goTo(0)} aria-label="Reset replay">
              <RotateCcw size={16} />
            </button>
          </div>

          <input
            className="replay-slider"
            type="range"
            min="0"
            max={Math.max(totalPlies, 1)}
            value={safePly}
            onChange={(event) => goTo(Number(event.target.value))}
            aria-label="Replay move position"
          />

          <div className="replay-position-info">
            <span>{safePly === 0 ? "Starting position" : `Move ${currentMove?.move_number ?? "—"} · ${currentMove?.color ?? ""}`}</span>
            <span>{safePly === totalPlies ? "Final position" : "Navigate through the game"}</span>
          </div>
        </div>

        <aside className="replay-details">
          <div className="replay-detail-card">
            <span className="replay-detail-label">PLAYED MOVE</span>
            <strong className="replay-main-move">
              {currentMove?.played_move ?? "Initial position"}
            </strong>
            {currentMove && (
              <span className={`replay-quality ${qualityClass(currentMove.move_quality)}`}>
                {currentMove.move_quality}
              </span>
            )}
          </div>

          <div className="replay-detail-card">
            <span className="replay-detail-label">ENGINE BEST MOVE</span>
            <strong>{currentMove?.best_move ?? "—"}</strong>
            <span className="replay-muted">As recorded in the Stockfish report</span>
          </div>

          <div className="replay-evaluation-grid">
            <div className="replay-detail-card">
              <span className="replay-detail-label">EVALUATION BEFORE</span>
              <strong>{scoreText(currentMove?.score_before_cp)}</strong>
            </div>
            <div className="replay-detail-card">
              <span className="replay-detail-label">EVALUATION AFTER</span>
              <strong>{scoreText(currentMove?.score_after_cp)}</strong>
            </div>
          </div>

          <div className="replay-detail-card">
            <span className="replay-detail-label">CENTIPAWN LOSS</span>
            <strong>{currentMove ? `${currentMove.cp_loss} cp` : "—"}</strong>
            <span className="replay-muted">Reported loss for this move</span>
          </div>

          <div className="replay-move-list">
            <div className="replay-list-heading">
              <strong>MOVE HISTORY</strong>
              <span>{replay.orderedMoves.length} analyzed moves</span>
            </div>
            <div className="replay-move-scroll">
              {replay.orderedMoves.map((move, index) => (
                <button
                  type="button"
                  key={`${move.ply}-${index}`}
                  className={`replay-move-row ${safePly === index + 1 ? "active" : ""}`}
                  onClick={() => goTo(index + 1)}
                >
                  <span className="replay-move-number">
                    {move.move_number}{move.color === "black" ? "..." : "."}
                  </span>
                  <span className="replay-move-san">{move.played_move}</span>
                  <span className={`replay-move-quality ${qualityClass(move.move_quality)}`}>
                    {move.move_quality}
                  </span>
                </button>
              ))}
              {replay.orderedMoves.length === 0 && (
                <p className="replay-muted">No analyzed moves are available.</p>
              )}
            </div>
          </div>
        </aside>
      </div>
    </section>
  );
}
