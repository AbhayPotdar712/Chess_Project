import { useEffect, useState } from "react";
import { Send, Bot, User, Loader2, Brain, Gamepad2, RefreshCw } from "lucide-react";
import "./LocalCoachChat.css";
import { getConfiguredUsername } from "../services/appSettings";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000/api";

type Message = {
  role: "assistant" | "user";
  content: string;
};

type AvailableGame = {
  id: number;
  white?: string;
  black?: string;
  played_at?: string;
};

type ReportMove = {
  move_number?: number;
  color?: string;
  played_move?: string;
  best_move?: string;
  cp_loss?: number | null;
  move_quality?: string;
  score_before_cp?: number;
  score_after_cp?: number;
  is_analyzed?: boolean;
};

function buildGameContext(report: Record<string, unknown>, gameId: string) {
  const game = (report.game && typeof report.game === "object"
    ? report.game
    : report) as Record<string, unknown>;

  const moves = Array.isArray(report.moves)
    ? report.moves as ReportMove[]
    : [];

  const mistakes = moves
    .filter((move) => Number(move.cp_loss ?? 0) >= 75)
    .sort((a, b) => Number(b.cp_loss ?? 0) - Number(a.cp_loss ?? 0))
    .slice(0, 12);

  const analyzedCount = moves.filter(
    (move) => move.is_analyzed !== false && move.cp_loss !== undefined
  ).length;

  return [
    `GAME ID: ${gameId}`,
    `WHITE: ${report.white_username ?? (typeof game.white === "string" ? game.white : "Unknown")}`,
    `BLACK: ${report.black_username ?? (typeof game.black === "string" ? game.black : "Unknown")}`,
    `RESULT: ${game.result ?? "Unknown"}`,
    `TIME CONTROL: ${game.time_control ?? "Unknown"}`,
    `OPENING: ${report.opening ?? game.opening ?? game.eco ?? "Unknown"}`,
    `EVALUATION PERSPECTIVE: ${report.score_perspective ?? "white"}`,
    `ENGINE DEPTHS: ${report.analysis_depths ?? "not available"}`,
    `TOTAL MOVES IN REPORT: ${moves.length}`,
    `MOVES WITH EVALUATION DATA: ${analyzedCount}`,
    "",
    "IMPORTANT ENGINE-IDENTIFIED MOMENTS:",
    ...(
      mistakes.length
        ? mistakes.map((move) =>
            `Move ${move.move_number ?? "?"} (${move.color ?? "?"}): played ${move.played_move ?? "unknown"}, best move ${move.best_move ?? "unknown"}, centipawn loss ${move.cp_loss ?? "unknown"}, classification ${move.move_quality ?? "unknown"}.`
          )
        : ["No significant mistakes (75+ centipawn loss) were found in the available report data."]
    ),
    "",
    "FULL GAME REPORT SUMMARY:",
    String(game.summary ?? report.summary ?? "No written summary available."),
    "",
    "IMPORTANT: Only discuss moves and engine evaluations present in this supplied report. Do not invent moves, positions, engine scores, or tactical variations. If the report lacks enough information, explicitly say so. Treat centipawn loss and move classifications as engine-analysis data, not absolute proof of the best human decision."
  ].join("\n");
}

export default function LocalCoachChat() {
  const [messages, setMessages] = useState<Message[]>([
    {
      role: "assistant",
      content: "Hello! I'm your local AI Chess Coach. Load one of your analyzed games or ask me a chess question. Your conversations are processed locally using Ollama."
    }
  ]);
  const [question, setQuestion] = useState("");
  const [skill, setSkill] = useState("intermediate");
  const [gameId, setGameId] = useState("");
  const [availableGames, setAvailableGames] = useState<AvailableGame[]>([]);
  const [gameContext, setGameContext] = useState("");
  const [gameLabel, setGameLabel] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingGame, setLoadingGame] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("Checking local model...");

  useEffect(() => {
    fetch(`${API_BASE}/coach/status`)
      .then(async (response) => {
        if (!response.ok) throw new Error("Backend unavailable");
        return response.json();
      })
      .then((data) => {
        setStatus(
          data.ollama_available && data.model_available
            ? `Connected · ${data.model || "Local model"}`
            : "Ollama or model unavailable"
        );
      })
      .catch(() => setStatus("Backend connection unavailable"));
  }, []);

  useEffect(() => {
    let active = true;
    const loadAvailableGames = () => getConfiguredUsername()
      .then(username => fetch(`${API_BASE}/games/player/${encodeURIComponent(username)}?limit=100&offset=0`))
      .then(async response => {
        if (!response.ok) throw new Error("Unable to load your imported games.");
        return response.json();
      })
      .then((data: { games?: AvailableGame[] }) => { if (active) setAvailableGames(data.games ?? []); })
      .catch(() => { if (active) setAvailableGames([]); });
    void loadAvailableGames();
    const poll = window.setInterval(() => { void loadAvailableGames(); }, 60_000);
    return () => { active = false; window.clearInterval(poll); };
  }, []);

  async function loadGame() {
    if (!gameId.trim() || !/^\d+$/.test(gameId.trim())) {
      setError("Enter a valid numeric game ID.");
      return;
    }

    setLoadingGame(true);
    setError("");

    try {
      const response = await fetch(
        `${API_BASE}/reports/games/${encodeURIComponent(gameId.trim())}`
      );

      let data = await response.json().catch(() => ({}));

      if (response.status === 409 && String(data.detail || "").includes("No Stockfish evaluations")) {
        const analysis = await fetch(`${API_BASE}/analysis/games/${encodeURIComponent(gameId.trim())}?depth=8`, {
          method: "POST",
        });
        const analysisData = await analysis.json().catch(() => ({}));
        if (!analysis.ok) {
          throw new Error(analysisData.detail || `Game analysis failed (${analysis.status}).`);
        }
        const refreshedReport = await fetch(`${API_BASE}/reports/games/${encodeURIComponent(gameId.trim())}`);
        data = await refreshedReport.json().catch(() => ({}));
        if (!refreshedReport.ok) {
          throw new Error(data.detail || `Unable to load analyzed game (${refreshedReport.status}).`);
        }
      } else if (!response.ok) {
        throw new Error(data.detail || `Unable to load game report (${response.status}).`);
      }

      const context = buildGameContext(data, gameId.trim());
      setGameContext(context);
      setGameLabel(`Game #${gameId.trim()} loaded`);
      setMessages((previous) => [
        ...previous,
        {
          role: "assistant",
          content: `Game #${gameId.trim()} has been loaded into my context. You can now ask me about its mistakes, decisions, and engine evaluations.`
        }
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load game.");
    } finally {
      setLoadingGame(false);
    }
  }

  async function sendMessage() {
    const text = question.trim();
    if (!text || loading) return;

    setMessages((previous) => [...previous, { role: "user", content: text }]);
    setQuestion("");
    setLoading(true);
    setError("");

    try {
      const response = await fetch(`${API_BASE}/coach/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: text,
          game_context: gameContext || null,
          skill_level: skill
        })
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.detail || "The local AI coach could not respond.");
      }

      const answer = data.answer || data.response || data.message ||
        "The model returned an empty response.";

      setMessages((previous) => [
        ...previous,
        { role: "assistant", content: answer }
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "AI request failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="local-coach">
      <div className="local-coach-header">
        <div className="local-coach-heading">
          <div className="local-coach-icon"><Brain size={22} /></div>
          <div>
            <h2>Local AI Chess Coach</h2>
            <p>Private chess coaching powered by your local model</p>
          </div>
        </div>
        <span className={`coach-status ${status.startsWith("Connected") ? "online" : ""}`}>
          <span className="status-dot" /> {status}
        </span>
      </div>

      <div className="coach-game-loader">
        <div className="coach-section-title">
          <Gamepad2 size={17} />
          <strong>Load a game for personalized coaching</strong>
        </div>
        <div className="coach-game-controls">
          <select value={gameId} onChange={event => setGameId(event.target.value)} aria-label="Choose an imported game">
            <option value="">Choose a recent imported game…</option>
            {availableGames.map(game => <option key={game.id} value={game.id}>#{game.id} · {game.white || "White"} vs {game.black || "Black"}{game.played_at ? ` · ${new Date(game.played_at).toLocaleDateString()}` : ""}</option>)}
          </select>
          <input
            value={gameId}
            onChange={(event) => setGameId(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void loadGame();
            }}
            placeholder="Enter your game ID"
            aria-label="Game ID"
          />
          <button onClick={() => void loadGame()} disabled={loadingGame}>
            {loadingGame ? <Loader2 className="spin" size={16} /> : <RefreshCw size={16} />}
            {loadingGame ? "Loading..." : "Load game"}
          </button>
        </div>
        {gameLabel && <p className="coach-game-loaded">{gameLabel} · Context attached to your questions</p>}
        <p className="coach-hint">Load a game report after running its Stockfish analysis for the best results.</p>
      </div>

      <div className="coach-chat-settings">
        <label htmlFor="coach-skill">Coaching level</label>
        <select id="coach-skill" value={skill} onChange={(event) => setSkill(event.target.value)}>
          <option value="beginner">Beginner</option>
          <option value="intermediate">Intermediate</option>
          <option value="advanced">Advanced</option>
        </select>
        {gameContext && <span className="context-attached">Game context attached</span>}
      </div>

      <div className="coach-messages" aria-live="polite">
        {messages.map((message, index) => (
          <div className={`coach-message ${message.role}`} key={index}>
            <div className="coach-message-avatar">
              {message.role === "assistant" ? <Bot size={17} /> : <User size={17} />}
            </div>
            <div className="coach-message-content">{message.content}</div>
          </div>
        ))}
        {loading && (
          <div className="coach-message assistant">
            <div className="coach-message-avatar"><Bot size={17} /></div>
            <div className="coach-message-content"><Loader2 className="spin" size={17} /> Thinking locally...</div>
          </div>
        )}
      </div>

      {error && <div className="coach-error">{error}</div>}

      <div className="coach-input-area">
        <textarea
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              void sendMessage();
            }
          }}
          placeholder="Ask about your game, tactics, strategy, or training..."
          rows={2}
        />
        <button onClick={() => void sendMessage()} disabled={loading || !question.trim()}>
          {loading ? <Loader2 className="spin" size={18} /> : <Send size={18} />}
          Send
        </button>
      </div>

      <p className="coach-privacy-note">
        <span /> Local inference through Ollama · No external AI API required
      </p>
    </section>
  );
}
