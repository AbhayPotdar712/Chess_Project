
import { useMemo, useState } from "react";
import { Chess, type Square } from "chess.js";
import { BrainCircuit, RotateCcw, Send, Sparkles, Target } from "lucide-react";
import "./TrainingArenaPage.css";

const API = (import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000/api").replace(/\/$/, "");

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

const PIECES: Record<string, string> = {
  wk:"♔", wq:"♕", wr:"♖", wb:"♗", wn:"♘", wp:"♙",
  bk:"♚", bq:"♛", br:"♜", bb:"♝", bn:"♞", bp:"♟",
};

type Evaluation = {
  played_move: string;
  played_san: string;
  best_move_uci: string;
  best_move_san: string;
  centipawn_loss: number | null;
  best_mate: number | null;
  played_mate: number | null;
  quality: string;
  depth: number;
  fen_after: string;
  is_check: boolean;
  is_checkmate: boolean;
  game_over: boolean;
};

function makeGame(fen: string) {
  return new Chess(fen);
}

export default function TrainingArenaPage() {
  const [fen, setFen] = useState(START_FEN);
  const [game, setGame] = useState(() => makeGame(START_FEN));
  const [selected, setSelected] = useState<Square | null>(null);
  const [moveText, setMoveText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [evaluation, setEvaluation] = useState<Evaluation | null>(null);
  const [depth, setDepth] = useState(12);
  const [fenInput, setFenInput] = useState(START_FEN);
  const [positionHistory, setPositionHistory] = useState<string[]>([]);

  const board = useMemo(() => game.board(), [game]);

  async function submitMove(move: string) {
    setError("");
    setEvaluation(null);
    setLoading(true);

    try {
      const response = await fetch(`${API}/training/evaluate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fen, move, depth }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.detail || "Move evaluation failed.");
      }

      setEvaluation(data);
      setPositionHistory((history) => [...history, fen]);
      const nextGame = makeGame(data.fen_after);
      setGame(nextGame);
      setFen(nextGame.fen());
      setFenInput(nextGame.fen());
      setMoveText("");
      setSelected(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not evaluate move.");
    } finally {
      setLoading(false);
    }
  }

  function clickSquare(square: Square) {
    if (!selected) {
      if (game.get(square)) setSelected(square);
      return;
    }

    if (selected === square) {
      setSelected(null);
      return;
    }

    const candidate = new Chess(fen);
    try {
      const played = candidate.move({ from: selected, to: square, promotion: "q" });
      if (!played) throw new Error("Illegal move");
      const uci = `${selected}${square}${played.promotion || ""}`;
      void submitMove(uci);
    } catch {
      if (game.get(square)) setSelected(square);
      else setSelected(null);
    }
  }

  function resetPosition() {
    const fresh = makeGame(START_FEN);
    setGame(fresh);
    setFen(START_FEN);
    setFenInput(START_FEN);
    setSelected(null);
    setEvaluation(null);
    setError("");
    setMoveText("");
    setPositionHistory([]);
  }

  function undoMove() {
    const previousFen = positionHistory.at(-1);
    if (!previousFen) return;
    const previousGame = makeGame(previousFen);
    setPositionHistory((history) => history.slice(0, -1));
    setGame(previousGame);
    setFen(previousGame.fen());
    setFenInput(previousGame.fen());
    setEvaluation(null);
    setError("");
  }

  function loadFen() {
    try {
      const fresh = makeGame(fenInput.trim());
      setGame(fresh);
      setFen(fresh.fen());
      setEvaluation(null);
      setError("");
      setSelected(null);
      setPositionHistory([]);
      setFenInput(fresh.fen());
    } catch {
      setError("Invalid FEN. Please enter a valid chess position.");
    }
  }

  return (
    <main className="training-page">
      <header className="training-heading">
        <div>
          <div className="training-eyebrow"><Sparkles size={14}/> LOCAL ENGINE TRAINING</div>
          <h1>Training Arena</h1>
          <p>Practise positions and get move-by-move feedback from Stockfish.</p>
        </div>
        <div className="training-heading-actions">
          <button className="training-secondary" onClick={undoMove} disabled={!positionHistory.length || loading}>Undo</button>
          <button className="training-reset" onClick={resetPosition} disabled={loading}><RotateCcw size={16}/> New position</button>
        </div>
      </header>

      <div className="training-layout">
        <section className="training-board-panel">
          <div className="training-board-top"><span>WHITE TO MOVE / BLACK TO MOVE</span><span>STOCKFISH · DEPTH {depth}</span></div>
          <div className="training-board" role="group" aria-label="Interactive chessboard">
            {board.map((row, r) => row.map((piece, c) => {
              const square = `${"abcdefgh"[c]}${8-r}` as Square;
              const light = (r+c)%2===0;
              const isSelected = selected === square;
              return (
                <button
                  key={square}
                  aria-label={`${square}${piece ? ` ${piece.color === "w" ? "white" : "black"} ${piece.type}` : ""}`}
                  className={`training-square ${light ? "light" : "dark"} ${isSelected ? "selected" : ""}`}
                  onClick={() => clickSquare(square)}
                  disabled={loading}
                >
                  {c===0 && <span className="rank-label">{8-r}</span>}
                  {r===7 && <span className="file-label">{ "abcdefgh"[c] }</span>}
                  {piece && <span className={`chess-piece ${piece.color==="w"?"white-piece":"black-piece"}`}>{PIECES[piece.color+piece.type]}</span>}
                </button>
              );
            }))}
          </div>
          <div className="training-board-hint">Select a piece, then select its destination square. Promotions default to queen.</div>
        </section>

        <aside className="training-side">
          <section className="training-card">
            <div className="training-card-title"><Target size={18}/> Move submission</div>
            <form onSubmit={(e) => { e.preventDefault(); void submitMove(moveText); }}>
              <label htmlFor="training-move">Enter SAN or UCI notation</label>
              <div className="training-move-row">
                <input id="training-move" value={moveText} onChange={e=>setMoveText(e.target.value)} placeholder="e.g. Nf3 or e2e4" disabled={loading}/>
                <button disabled={loading || !moveText.trim()} aria-label="Evaluate move"><Send size={16}/></button>
              </div>
            </form>
            <label htmlFor="training-depth">Engine depth: {depth}</label>
            <input id="training-depth" className="training-range" type="range" min="8" max="20" step="1" value={depth} onChange={e=>setDepth(Number(e.target.value))}/>
            <label htmlFor="training-fen">Load a FEN position</label>
            <textarea id="training-fen" value={fenInput} onChange={e=>setFenInput(e.target.value)} rows={3}/>
            <button className="training-secondary" onClick={loadFen} disabled={loading}>Load position</button>
            {error && <div className="training-error">{error}</div>}
            {loading && <div className="training-loading">Stockfish is analysing your move…</div>}
          </section>

          <section className="training-card training-feedback">
            <div className="training-card-title"><BrainCircuit size={18}/> Engine feedback</div>
            {!evaluation ? (
              <div className="training-empty">Make a move to receive Stockfish analysis, best-move comparison and centipawn loss.</div>
            ) : (
              <>
                <div className="training-quality">{evaluation.quality}</div>
                <div className="training-result-grid">
                  <div><span>Your move</span><strong>{evaluation.played_san}</strong></div>
                  <div><span>Best move</span><strong>{evaluation.best_move_san}</strong></div>
                  <div><span>Centipawn loss</span><strong>{evaluation.centipawn_loss == null ? 'Mate score changed' : `${evaluation.centipawn_loss} cp`}</strong></div>
                  <div><span>Analysis depth</span><strong>{evaluation.depth}</strong></div>
                </div>
                {evaluation.is_checkmate && <p className="training-success">Checkmate!</p>}
                {evaluation.is_check && !evaluation.is_checkmate && <p className="training-note">The move gives check.</p>}
                <p className="training-note">The engine's best move is a recommendation, not a guarantee of a forced win.</p>
              </>
            )}
          </section>
        </aside>
      </div>
      <footer className="training-disclaimer">Analysis is generated locally by Stockfish. Results depend on engine depth and hardware. Move-quality labels use this application's centipawn-loss thresholds.</footer>
    </main>
  );
}
